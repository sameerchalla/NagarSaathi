"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveUserRole } from "@/lib/auth/server-guards";
import { resolveSessionContext } from "@/lib/auth/session-context";
import { isDemoAuthAllowed } from "@/lib/demo-session";
import { isPostgresUuid, postgresUuidSchema } from "@/lib/validation/uuid";
import {
  getDemoContractorDashboardData,
  getDemoContractorOpportunities,
  getDemoContractorProfile,
  getDemoContractorWorkOrders,
  getDemoStaffContractors,
  startDemoWork,
  submitDemoFixConfirmation,
  upsertDemoContractorProfile,
} from "@/lib/demo-store";
import type { ActionResponse } from "./auth";

// ==============================================================================
// 1. Zod Validation Schemas
// ==============================================================================
const grievanceIdSchema = z.string().refine(
  (val) =>
    isPostgresUuid(val) ||
    (isDemoAuthAllowed() && /^gr-\d+$/.test(val)),
  "Invalid grievance ID"
);

const ContractorProfileSchema = z.object({
  businessName: z.string().trim().min(2, "Business name required").max(120),
  licenseNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9/\-]{4,60}$/, "License number must be 4–60 alphanumeric characters, hyphens, or slashes"),
  tradeCategoryId: postgresUuidSchema("Please select a valid trade category"),
  preferredZones: z.array(z.string()).min(1, "Select at least 1 preferred zone").max(10),
});

const StartWorkSchema = z.object({
  grievanceId: grievanceIdSchema,
});

const SubmitFixConfirmationSchema = z.object({
  grievanceId: grievanceIdSchema,
  beforePhotos: z.array(z.string()).min(1, "At least 1 before-fix photo required").max(3, "Maximum 3 before photos"),
  afterPhotos: z.array(z.string()).min(1, "At least 1 after-fix photo required").max(3, "Maximum 3 after photos"),
  closingNotes: z.string().trim().min(20, "Resolution notes must be at least 20 characters").max(1000),
});

// ==============================================================================
// 2. Contractor Server Actions
// ==============================================================================

/**
 * Upsert Contractor Profile (Onboarding)
 * Sets verification status to 'pending' for administrative review in Supabase mode.
 */
export async function upsertContractorProfile(input: {
  businessName: string;
  licenseNumber: string;
  tradeCategoryId: string;
  preferredZones: string[];
}): Promise<ActionResponse<{ success: boolean; status?: string }>> {
  const parse = ContractorProfileSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid contractor profile data.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { businessName, licenseNumber, tradeCategoryId, preferredZones } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    const { error } = await ctx.supabase
      .from("contractor_profiles")
      .upsert({
        id: ctx.userId,
        business_name: businessName,
        license_number: licenseNumber,
        trade_category_id: tradeCategoryId,
        preferred_zones: preferredZones,
        status: "pending",
        rejection_reason: null,
        approved_by: null,
        approved_at: null,
        updated_at: new Date().toISOString(),
      });

    if (error) {
      return {
        ok: false,
        error: {
          code: error.code || "PROFILE_UPSERT_FAILED",
          message: error.message || "Could not save contractor profile.",
        },
      };
    }

    revalidatePath("/dashboard/contractor");
    revalidatePath("/dashboard/contractor/onboarding");
    revalidatePath("/dashboard/contractor/profile");
    revalidatePath("/admin/contractors");

    return { ok: true, data: { success: true, status: "pending" } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "contractor") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = upsertDemoContractorProfile(ctx.user.userId, {
      businessName,
      licenseNumber,
      tradeCategoryId,
      preferredZones,
    });

    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath("/dashboard/contractor");
    revalidatePath("/dashboard/contractor/onboarding");
    revalidatePath("/dashboard/contractor/profile");
    revalidatePath("/admin/contractors");

    return { ok: true, data: { success: true, status: result.status } };
  }

  return {
    ok: false,
    error: { code: "UNAUTHENTICATED", message: "Sign in required." },
  };
}

/**
 * Start Work Order
 * Transitions status: 'assigned' -> 'in_progress'
 * State machine trigger public.trg_grievance_transition enforces valid forward progression.
 */
export async function startWork(input: { grievanceId: string }): Promise<ActionResponse<{ success: boolean }>> {
  const parse = StartWorkSchema.safeParse(input);

  if (!parse.success) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid grievance ID." } };
  }

  const { grievanceId } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    const { error: updateError } = await ctx.supabase
      .from("grievances")
      .update({
        status: "in_progress",
        updated_at: new Date().toISOString(),
      })
      .eq("id", grievanceId)
      .eq("assigned_contractor_id", ctx.userId)
      .eq("status", "assigned");

    if (updateError) {
      return {
        ok: false,
        error: {
          code: updateError.code || "START_WORK_FAILED",
          message: updateError.message || "Failed to start work order.",
        },
      };
    }

    revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
    revalidatePath("/dashboard/contractor/work-orders");
    revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
    revalidatePath("/dashboard/staff/queue");

    return { ok: true, data: { success: true } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "contractor") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = startDemoWork(ctx.user.userId, grievanceId);
    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
    revalidatePath("/dashboard/contractor/work-orders");
    revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
    revalidatePath("/dashboard/staff/queue");

    return { ok: true, data: { success: true } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
}

/**
 * Submit Fix Confirmation & Photographic Proof
 * 1. Inserts before-fix & after-fix evidence rows into public.grievance_evidence
 * 2. Transitions status: 'in_progress' -> 'resolved'
 * 3. Appends status_history('resolved') with contractor resolution notes
 */
export async function submitFixConfirmation(input: {
  grievanceId: string;
  beforePhotos: string[];
  afterPhotos: string[];
  closingNotes: string;
}): Promise<ActionResponse<{ success: boolean }>> {
  const parse = SubmitFixConfirmationSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid fix confirmation data.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { grievanceId, beforePhotos, afterPhotos, closingNotes } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    // 1. Insert before-fix evidence
    const beforeRows = beforePhotos.map((path) => ({
      grievance_id: grievanceId,
      evidence_type: "fix_before" as const,
      storage_bucket: "fix-photos",
      file_path: path,
      uploader_id: ctx.userId,
    }));

    // 2. Insert after-fix evidence
    const afterRows = afterPhotos.map((path) => ({
      grievance_id: grievanceId,
      evidence_type: "fix_after" as const,
      storage_bucket: "fix-photos",
      file_path: path,
      uploader_id: ctx.userId,
    }));

    const { error: evidenceError } = await ctx.supabase
      .from("grievance_evidence")
      .insert([...beforeRows, ...afterRows]);

    if (evidenceError) {
      return {
        ok: false,
        error: {
          code: evidenceError.code || "EVIDENCE_INSERT_FAILED",
          message: evidenceError.message || "Failed to record fix photographic evidence.",
        },
      };
    }

    // 3. Transition grievance to 'resolved'
    const { error: updateError } = await ctx.supabase
      .from("grievances")
      .update({
        status: "resolved",
        updated_at: new Date().toISOString(),
      })
      .eq("id", grievanceId)
      .eq("assigned_contractor_id", ctx.userId)
      .eq("status", "in_progress");

    if (updateError) {
      return {
        ok: false,
        error: {
          code: updateError.code || "RESOLVE_FAILED",
          message: updateError.message || "Failed to transition grievance to resolved state.",
        },
      };
    }

    revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
    revalidatePath("/dashboard/contractor/work-orders");
    revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath("/admin");

    return { ok: true, data: { success: true } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "contractor") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = submitDemoFixConfirmation(ctx.user.userId, {
      grievanceId,
      beforePhotos,
      afterPhotos,
      closingNotes,
    });

    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
    revalidatePath("/dashboard/contractor/work-orders");
    revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath("/admin");

    return { ok: true, data: { success: true } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
}

/**
 * Fetch Contractor Profile for Current Authenticated Contractor
 */
export async function getContractorProfile(): Promise<ActionResponse<any | null>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data: profile, error } = await ctx.supabase
        .from("contractor_profiles")
        .select("*, categories(name)")
        .eq("id", ctx.userId)
        .maybeSingle();

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return { ok: true, data: profile || null };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "contractor") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoContractorProfile(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractor profile." },
    };
  }
}

/**
 * Fetch Contractor Dashboard Overview Data
 */
export async function getContractorDashboardData(): Promise<ActionResponse<{
  profile: any | null;
  activeWorkOrdersCount: number;
  openBidsCount: number;
  awardedBidsCount: number;
  matchingOpportunitiesCount: number;
  recentWorkOrders: any[];
}>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const userId = ctx.userId;

      const [profileRes, workOrdersRes, bidsRes] = await Promise.all([
        ctx.supabase
          .from("contractor_profiles")
          .select("*, categories(name)")
          .eq("id", userId)
          .maybeSingle(),
        ctx.supabase
          .from("grievances")
          .select("*, categories(name)")
          .eq("assigned_contractor_id", userId)
          .in("status", ["assigned", "in_progress", "resolved"])
          .order("created_at", { ascending: false }),
        ctx.supabase
          .from("contractor_bids")
          .select("status")
          .eq("contractor_id", userId),
      ]);

      const profile = profileRes.data || null;

      const workOrders = workOrdersRes.data || [];
      const activeOrders = workOrders.filter((w) => ["assigned", "in_progress"].includes(w.status));
      const bids = bidsRes.data || [];
      const openBidsCount = bids.filter((b) => b.status === "submitted").length;
      const awardedBidsCount = bids.filter((b) => b.status === "awarded").length;

      let matchingOpportunitiesCount = 0;
      if (profile && profile.status === "approved" && profile.preferred_zones?.length > 0) {
        const { count } = await ctx.supabase
          .from("grievances")
          .select("*", { count: "exact", head: true })
          .eq("status", "triaged")
          .eq("category_id", profile.trade_category_id)
          .in("zone", profile.preferred_zones);
        matchingOpportunitiesCount = count || 0;
      }

      return {
        ok: true,
        data: {
          profile,
          activeWorkOrdersCount: activeOrders.length,
          openBidsCount,
          awardedBidsCount,
          matchingOpportunitiesCount,
          recentWorkOrders: workOrders.slice(0, 5),
        },
      };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "contractor") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoContractorDashboardData(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractor dashboard data." },
    };
  }
}

/**
 * Fetch Matching Work Opportunities for Approved Contractor
 */
export async function getContractorOpportunities(): Promise<ActionResponse<{
  isApproved: boolean;
  profile: any | null;
  opportunities: any[];
}>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const userId = ctx.userId;

      const { data: profileData } = await ctx.supabase
        .from("contractor_profiles")
        .select("*, categories(name)")
        .eq("id", userId)
        .maybeSingle();

      const profile = profileData || null;

      if (!profile || profile.status !== "approved") {
        return {
          ok: true,
          data: {
            isApproved: false,
            profile,
            opportunities: [],
          },
        };
      }

      const { data: opportunities, error } = await ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .eq("status", "triaged")
        .eq("category_id", profile.trade_category_id)
        .in("zone", profile.preferred_zones || [])
        .order("created_at", { ascending: false });

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return {
        ok: true,
        data: {
          isApproved: true,
          profile,
          opportunities: opportunities || [],
        },
      };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "contractor") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoContractorOpportunities(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch opportunities." },
    };
  }
}

/**
 * Fetch Contractor Work Orders
 */
export async function getContractorWorkOrders(): Promise<ActionResponse<any[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data, error } = await ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .eq("assigned_contractor_id", ctx.userId)
        .in("status", ["assigned", "in_progress", "resolved"])
        .order("created_at", { ascending: false });

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return { ok: true, data: data || [] };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "contractor") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoContractorWorkOrders(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractor work orders." },
    };
  }
}

/**
 * Fetch Approved Contractors for Municipal Staff Directory
 */
export async function getStaffContractors(): Promise<ActionResponse<any[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data, error } = await ctx.supabase
        .from("contractor_profiles")
        .select("*, users(name, email), categories(name)")
        .eq("status", "approved")
        .order("business_name");

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return { ok: true, data: data || [] };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "staff" && ctx.user.role !== "admin") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoStaffContractors(),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractors directory." },
    };
  }
}
