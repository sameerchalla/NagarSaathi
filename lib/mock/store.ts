"use client";

import { useState, useEffect, useCallback } from "react";
import {
  User,
  Category,
  Zone,
  ContractorProfile,
  Grievance,
  ContractorBid,
  StatusHistory,
  PriorityLevel,
  UserRole,
  PlatformMetrics,
} from "@/types/domain";
import {
  SEED_CATEGORIES,
  SEED_ZONES,
  SEED_USERS,
  SEED_CONTRACTOR_PROFILES,
  SEED_GRIEVANCES,
  SEED_BIDS,
  SEED_STATUS_HISTORY,
} from "./seed";
import { canTransition } from "../state-machine";
import { calculateSlaInfo } from "../sla";

const STORAGE_KEY = "nagarsaathi_prototype_store_v1";
const EVENT_KEY = "nagarsaathi_store_update";

interface StoreState {
  currentUser: User;
  categories: Category[];
  zones: Zone[];
  users: User[];
  contractors: ContractorProfile[];
  grievances: Grievance[];
  bids: ContractorBid[];
  statusHistory: StatusHistory[];
}

function getInitialState(): StoreState {
  if (typeof window === "undefined") {
    return {
      currentUser: SEED_USERS[0], // Priya Sharma (Citizen)
      categories: SEED_CATEGORIES,
      zones: SEED_ZONES,
      users: SEED_USERS,
      contractors: SEED_CONTRACTOR_PROFILES,
      grievances: SEED_GRIEVANCES,
      bids: SEED_BIDS,
      statusHistory: SEED_STATUS_HISTORY,
    };
  }

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return {
        currentUser: parsed.currentUser || SEED_USERS[0],
        categories: parsed.categories || SEED_CATEGORIES,
        zones: parsed.zones || SEED_ZONES,
        users: parsed.users || SEED_USERS,
        contractors: parsed.contractors || SEED_CONTRACTOR_PROFILES,
        grievances: parsed.grievances || SEED_GRIEVANCES,
        bids: parsed.bids || SEED_BIDS,
        statusHistory: parsed.statusHistory || SEED_STATUS_HISTORY,
      };
    }
  } catch (e) {
    console.error("Failed to load store from localStorage", e);
  }

  return {
    currentUser: SEED_USERS[0],
    categories: SEED_CATEGORIES,
    zones: SEED_ZONES,
    users: SEED_USERS,
    contractors: SEED_CONTRACTOR_PROFILES,
    grievances: SEED_GRIEVANCES,
    bids: SEED_BIDS,
    statusHistory: SEED_STATUS_HISTORY,
  };
}

export function useNagarSaathiStore() {
  const [state, setState] = useState<StoreState>(getInitialState);

  // Sync to localStorage and notify listeners on change
  const saveState = useCallback((newState: StoreState) => {
    setState(newState);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newState));
        window.dispatchEvent(new CustomEvent(EVENT_KEY, { detail: newState }));
      } catch (e) {
        console.error("Failed to save state to localStorage", e);
      }
    }
  }, []);

  // Listen to cross-window or inter-component updates
  useEffect(() => {
    const handleUpdate = (e: Event) => {
      const custom = e as CustomEvent<StoreState>;
      if (custom.detail) {
        setState(custom.detail);
      } else {
        setState(getInitialState());
      }
    };

    window.addEventListener(EVENT_KEY, handleUpdate);
    window.addEventListener("storage", handleUpdate);
    return () => {
      window.removeEventListener(EVENT_KEY, handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, []);

  // Role & User Switching
  const switchRole = useCallback(
    (role: UserRole) => {
      const matchingUser = state.users.find((u) => u.role === role) || state.users[0];
      const newState = { ...state, currentUser: matchingUser };
      saveState(newState);
      return matchingUser;
    },
    [state, saveState]
  );

  const setCurrentUser = useCallback(
    (user: User) => {
      const newState = { ...state, currentUser: user };
      saveState(newState);
    },
    [state, saveState]
  );

  // 1. File Grievance (Citizen)
  const fileGrievance = useCallback(
    (data: { category_id: string; zone: string; description: string; photos_url: string[] }) => {
      const newId = `gr-${Date.now().toString().slice(-4)}`;
      const now = new Date().toISOString();

      const newGrievance: Grievance = {
        id: newId,
        citizen_id: state.currentUser.id,
        citizen_name: state.currentUser.name,
        category_id: data.category_id,
        zone: data.zone,
        description: data.description,
        photos_url: data.photos_url,
        status: "filed",
        priority: null,
        assigned_contractor_id: null,
        assigned_contractor_name: null,
        created_at: now,
        updated_at: now,
      };

      const newHistory: StatusHistory = {
        id: `hist-${Date.now()}`,
        grievance_id: newId,
        status: "filed",
        updated_by: state.currentUser.id,
        actor_name: state.currentUser.name,
        actor_role: state.currentUser.role,
        notes: "Grievance filed with photographic evidence.",
        timestamp: now,
      };

      const newState: StoreState = {
        ...state,
        grievances: [newGrievance, ...state.grievances],
        statusHistory: [...state.statusHistory, newHistory],
      };

      saveState(newState);
      return newGrievance;
    },
    [state, saveState]
  );

  // 2. Triage Grievance (Staff)
  const triageGrievance = useCallback(
    (grievanceId: string, priority: PriorityLevel, notes?: string) => {
      const grievance = state.grievances.find((g) => g.id === grievanceId);
      if (!grievance) throw new Error("Grievance not found");

      if (!canTransition(grievance.status, "triaged", state.currentUser.role)) {
        throw new Error("Invalid transition: grievance cannot be triaged from current state");
      }

      const now = new Date().toISOString();
      const updatedGrievance: Grievance = {
        ...grievance,
        status: "triaged",
        priority,
        updated_at: now,
      };

      const newHistory: StatusHistory = {
        id: `hist-${Date.now()}`,
        grievance_id: grievanceId,
        status: "triaged",
        updated_by: state.currentUser.id,
        actor_name: state.currentUser.name,
        actor_role: state.currentUser.role,
        notes: notes || `Priority assessed as ${priority.toUpperCase()}. Opened for contractor bidding.`,
        timestamp: now,
      };

      const newState: StoreState = {
        ...state,
        grievances: state.grievances.map((g) => (g.id === grievanceId ? updatedGrievance : g)),
        statusHistory: [...state.statusHistory, newHistory],
      };

      saveState(newState);
      return updatedGrievance;
    },
    [state, saveState]
  );

  // 3. Upsert Contractor Profile (Contractor Onboarding / Resubmission)
  const upsertContractorProfile = useCallback(
    (data: {
      business_name: string;
      license_number: string;
      trade_category_id: string;
      preferred_zones: string[];
    }) => {
      const now = new Date().toISOString();
      const category = state.categories.find((c) => c.id === data.trade_category_id);
      const existing = state.contractors.find((c) => c.id === state.currentUser.id);

      const updatedProfile: ContractorProfile = {
        id: state.currentUser.id,
        business_name: data.business_name,
        license_number: data.license_number,
        trade_category_id: data.trade_category_id,
        trade_category_name: category ? category.name : "",
        preferred_zones: data.preferred_zones,
        status: "pending",
        rejection_reason: null,
        approved_by: null,
        approved_at: null,
        created_at: existing ? existing.created_at : now,
        updated_at: now,
        active_work_orders_count: existing ? existing.active_work_orders_count : 0,
      };

      const updatedContractors = existing
        ? state.contractors.map((c) => (c.id === state.currentUser.id ? updatedProfile : c))
        : [...state.contractors, updatedProfile];

      const newState: StoreState = {
        ...state,
        contractors: updatedContractors,
      };

      saveState(newState);
      return updatedProfile;
    },
    [state, saveState]
  );

  // 4. Verify Contractor (Admin: Approve / Reject with Reason)
  const verifyContractor = useCallback(
    (contractorId: string, decision: "approved" | "rejected", reason?: string) => {
      const contractor = state.contractors.find((c) => c.id === contractorId);
      if (!contractor) throw new Error("Contractor profile not found");

      if (decision === "rejected" && (!reason || reason.trim().length < 10)) {
        throw new Error("A rejection reason of at least 10 characters is required.");
      }

      const now = new Date().toISOString();
      const updatedContractor: ContractorProfile = {
        ...contractor,
        status: decision,
        rejection_reason: decision === "rejected" ? (reason || null) : null,
        approved_by: decision === "approved" ? state.currentUser.id : null,
        approved_at: decision === "approved" ? now : null,
        updated_at: now,
      };

      const newState: StoreState = {
        ...state,
        contractors: state.contractors.map((c) => (c.id === contractorId ? updatedContractor : c)),
      };

      saveState(newState);
      return updatedContractor;
    },
    [state, saveState]
  );

  // 5. Submit Bid (Contractor)
  const submitBid = useCallback(
    (grievanceId: string, bidNotes: string) => {
      const grievance = state.grievances.find((g) => g.id === grievanceId);
      if (!grievance) throw new Error("Grievance not found");

      if (grievance.status !== "triaged") {
        throw new Error("Bids can only be submitted for grievances in TRIAGED status");
      }

      const profile = state.contractors.find((c) => c.id === state.currentUser.id);
      if (!profile || profile.status !== "approved") {
        throw new Error("Only approved contractors can submit bids");
      }

      const alreadyBid = state.bids.some(
        (b) => b.contractor_id === state.currentUser.id && b.grievance_id === grievanceId
      );
      if (alreadyBid) {
        throw new Error("You have already submitted an active bid for this grievance.");
      }

      const now = new Date().toISOString();
      const newBid: ContractorBid = {
        id: `bid-${Date.now().toString().slice(-4)}`,
        contractor_id: state.currentUser.id,
        contractor_business_name: profile.business_name,
        contractor_license: profile.license_number,
        contractor_zones: profile.preferred_zones,
        grievance_id: grievanceId,
        bid_notes: bidNotes,
        status: "submitted",
        created_at: now,
        updated_at: now,
      };

      const newState: StoreState = {
        ...state,
        bids: [newBid, ...state.bids],
      };

      saveState(newState);
      return newBid;
    },
    [state, saveState]
  );

  // 6. Award Bid (Staff: Atomic Award)
  const awardBid = useCallback(
    (bidId: string) => {
      const bid = state.bids.find((b) => b.id === bidId);
      if (!bid) throw new Error("Bid not found");

      const grievance = state.grievances.find((g) => g.id === bid.grievance_id);
      if (!grievance) throw new Error("Grievance not found");

      if (!canTransition(grievance.status, "assigned", state.currentUser.role)) {
        throw new Error("Cannot award bid: grievance is not in TRIAGED status");
      }

      const contractor = state.contractors.find((c) => c.id === bid.contractor_id);
      const businessName = contractor ? contractor.business_name : "Assigned Contractor";
      const now = new Date().toISOString();

      // Atomic updates:
      // (a) Selected bid -> 'awarded'
      // (b) Sibling bids on this grievance -> 'rejected'
      const updatedBids = state.bids.map((b) => {
        if (b.id === bidId) {
          return { ...b, status: "awarded" as const, updated_at: now };
        }
        if (b.grievance_id === grievance.id && b.status === "submitted") {
          return { ...b, status: "rejected" as const, updated_at: now };
        }
        return b;
      });

      // (c) Grievance -> 'assigned'
      const updatedGrievance: Grievance = {
        ...grievance,
        status: "assigned",
        assigned_contractor_id: bid.contractor_id,
        assigned_contractor_name: businessName,
        updated_at: now,
      };

      // (d) Status History row
      const newHistory: StatusHistory = {
        id: `hist-${Date.now()}`,
        grievance_id: grievance.id,
        status: "assigned",
        updated_by: state.currentUser.id,
        actor_name: state.currentUser.name,
        actor_role: state.currentUser.role,
        notes: `Work order awarded to ${businessName}. Competitive bidding closed.`,
        timestamp: now,
      };

      const newState: StoreState = {
        ...state,
        bids: updatedBids,
        grievances: state.grievances.map((g) => (g.id === grievance.id ? updatedGrievance : g)),
        statusHistory: [...state.statusHistory, newHistory],
      };

      saveState(newState);
      return updatedGrievance;
    },
    [state, saveState]
  );

  // 7. Reject Bid (Staff: Single Bid)
  const rejectBid = useCallback(
    (bidId: string) => {
      const now = new Date().toISOString();
      const newState: StoreState = {
        ...state,
        bids: state.bids.map((b) =>
          b.id === bidId ? { ...b, status: "rejected" as const, updated_at: now } : b
        ),
      };
      saveState(newState);
    },
    [state, saveState]
  );

  // 8. Start Work (Contractor)
  const startWork = useCallback(
    (grievanceId: string) => {
      const grievance = state.grievances.find((g) => g.id === grievanceId);
      if (!grievance) throw new Error("Grievance not found");

      if (!canTransition(grievance.status, "in_progress", state.currentUser.role)) {
        throw new Error("Cannot start work: grievance is not in ASSIGNED status");
      }

      const now = new Date().toISOString();
      const updatedGrievance: Grievance = {
        ...grievance,
        status: "in_progress",
        updated_at: now,
      };

      const newHistory: StatusHistory = {
        id: `hist-${Date.now()}`,
        grievance_id: grievanceId,
        status: "in_progress",
        updated_by: state.currentUser.id,
        actor_name: state.currentUser.name,
        actor_role: state.currentUser.role,
        notes: "Contractor mobilized on site. Field execution actively in progress.",
        timestamp: now,
      };

      const newState: StoreState = {
        ...state,
        grievances: state.grievances.map((g) => (g.id === grievanceId ? updatedGrievance : g)),
        statusHistory: [...state.statusHistory, newHistory],
      };

      saveState(newState);
      return updatedGrievance;
    },
    [state, saveState]
  );

  // 9. Submit Fix Confirmation (Contractor)
  const submitFixConfirmation = useCallback(
    (
      grievanceId: string,
      data: {
        before_photos_url: string[];
        after_photos_url: string[];
        closing_notes: string;
      }
    ) => {
      const grievance = state.grievances.find((g) => g.id === grievanceId);
      if (!grievance) throw new Error("Grievance not found");

      if (!canTransition(grievance.status, "resolved", state.currentUser.role)) {
        throw new Error("Cannot resolve: grievance must be in IN_PROGRESS status");
      }

      const now = new Date().toISOString();
      const updatedGrievance: Grievance = {
        ...grievance,
        status: "resolved",
        before_photos_url: data.before_photos_url,
        after_photos_url: data.after_photos_url,
        closing_notes: data.closing_notes,
        updated_at: now,
      };

      const newHistory: StatusHistory = {
        id: `hist-${Date.now()}`,
        grievance_id: grievanceId,
        status: "resolved",
        updated_by: state.currentUser.id,
        actor_name: state.currentUser.name,
        actor_role: state.currentUser.role,
        notes: data.closing_notes,
        timestamp: now,
        photos: data.after_photos_url,
      };

      const newState: StoreState = {
        ...state,
        grievances: state.grievances.map((g) => (g.id === grievanceId ? updatedGrievance : g)),
        statusHistory: [...state.statusHistory, newHistory],
      };

      saveState(newState);
      return updatedGrievance;
    },
    [state, saveState]
  );

  // 10. Update Name (User Profile)
  const updateOwnName = useCallback(
    (newName: string) => {
      const now = new Date().toISOString();
      const updatedUser: User = {
        ...state.currentUser,
        name: newName,
        updated_at: now,
      };

      const newState: StoreState = {
        ...state,
        currentUser: updatedUser,
        users: state.users.map((u) => (u.id === state.currentUser.id ? updatedUser : u)),
      };

      saveState(newState);
      return updatedUser;
    },
    [state, saveState]
  );

  // 11. Reset Demo Data
  const resetDemoData = useCallback(() => {
    const freshState: StoreState = {
      currentUser: SEED_USERS[0],
      categories: SEED_CATEGORIES,
      zones: SEED_ZONES,
      users: SEED_USERS,
      contractors: SEED_CONTRACTOR_PROFILES,
      grievances: SEED_GRIEVANCES,
      bids: SEED_BIDS,
      statusHistory: SEED_STATUS_HISTORY,
    };
    saveState(freshState);
  }, [saveState]);

  // Derived Metrics
  const getMetrics = useCallback((): PlatformMetrics => {
    const filed = state.grievances.filter((g) => g.status === "filed").length;
    const triaged = state.grievances.filter((g) => g.status === "triaged").length;
    const assigned = state.grievances.filter((g) => g.status === "assigned").length;
    const in_progress = state.grievances.filter((g) => g.status === "in_progress").length;
    const resolved = state.grievances.filter((g) => g.status === "resolved").length;

    const overdueCount = state.grievances.filter((g) => {
      if (g.status === "resolved") return false;
      const sla = calculateSlaInfo(g.created_at, g.priority);
      return sla.isOverdue;
    }).length;

    const pendingContractors = state.contractors.filter((c) => c.status === "pending").length;

    return {
      filed_count: filed,
      triaged_count: triaged,
      assigned_count: assigned,
      in_progress_count: in_progress,
      resolved_count: resolved,
      avg_resolution_hours: 41.5,
      overdue_count: overdueCount,
      contractor_response_rate: 85,
      pending_verifications_count: pendingContractors,
      oldest_pending_days: 2,
    };
  }, [state.grievances, state.contractors]);

  return {
    ...state,
    switchRole,
    setCurrentUser,
    fileGrievance,
    triageGrievance,
    upsertContractorProfile,
    verifyContractor,
    submitBid,
    awardBid,
    rejectBid,
    startWork,
    submitFixConfirmation,
    updateOwnName,
    resetDemoData,
    getMetrics,
  };
}
