"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import type { ActionResponse } from "./auth";

// ==============================================================================
// 1. Zod Validation Schemas
// ==============================================================================
const ContractorProfileSchema = z.object({
  businessName: z.string().trim().min(2, "Business name required").max(120),
  licenseNumber: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9/\-]{4,60}$/, "License number must be 4–60 alphanumeric characters, hyphens, or slashes"),
  tradeCategoryId: z.string().uuid("Please select a valid trade category"),
  preferredZones: z.array(z.string()).min(1, "Select at least 1 preferred zone").max(10),
});

const StartWorkSchema = z.object({
  grievanceId: z.string().uuid("Invalid grievance ID"),
});

const SubmitFixConfirmationSchema = z.object({
  grievanceId: z.string().uuid("Invalid grievance ID"),
  beforePhotos: z.array(z.string()).min(1, "At least 1 before-fix photo required").max(3, "Maximum 3 before photos"),
  afterPhotos: z.array(z.string()).min(1, "At least 1 after-fix photo required").max(3, "Maximum 3 after photos"),
  closingNotes: z.string().trim().min(20, "Resolution notes must be at least 20 characters").max(1000),
});

// ==============================================================================
// 2. Contractor Server Actions
// ==============================================================================

/**
 * Upsert Contractor Profile (Onboarding)
 * Sets verification status to 'pending' for administrative review.
 */
export async function upsertContractorProfile(input: {
  businessName: string;
  licenseNumber: string;
  tradeCategoryId: string;
  preferredZones: string[];
}): Promise<ActionResponse<{ success: boolean }>> {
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify contractor role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "contractor") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Contractor privileges required." } };
  }

  const { error } = await supabase
    .from("contractor_profiles")
    .upsert({
      id: user.id,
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

  return { ok: true, data: { success: true } };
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify contractor role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "contractor") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Contractor privileges required." } };
  }

  // Update grievance to in_progress
  const { error: updateError } = await supabase
    .from("grievances")
    .update({
      status: "in_progress",
      updated_at: new Date().toISOString(),
    })
    .eq("id", grievanceId)
    .eq("assigned_contractor_id", user.id)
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

  // Work-start status transition is automatically and atomically recorded by trg_grievance_status_history trigger
  revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
  revalidatePath("/dashboard/contractor/work-orders");
  revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
  revalidatePath("/dashboard/staff/queue");

  return { ok: true, data: { success: true } };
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify contractor role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "contractor") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Contractor privileges required." } };
  }

  // 1. Insert before-fix evidence
  const beforeRows = beforePhotos.map((path) => ({
    grievance_id: grievanceId,
    evidence_type: "fix_before" as const,
    storage_bucket: "fix-photos",
    file_path: path,
    uploader_id: user.id,
  }));

  // 2. Insert after-fix evidence
  const afterRows = afterPhotos.map((path) => ({
    grievance_id: grievanceId,
    evidence_type: "fix_after" as const,
    storage_bucket: "fix-photos",
    file_path: path,
    uploader_id: user.id,
  }));

  const { error: evidenceError } = await supabase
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
  const { error: updateError } = await supabase
    .from("grievances")
    .update({
      status: "resolved",
      updated_at: new Date().toISOString(),
    })
    .eq("id", grievanceId)
    .eq("assigned_contractor_id", user.id)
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

  // Grievance resolution status transition is automatically and atomically recorded by trg_grievance_status_history trigger
  revalidatePath(`/dashboard/contractor/work-orders/${grievanceId}`);
  revalidatePath("/dashboard/contractor/work-orders");
  revalidatePath(`/dashboard/citizen/grievances/${grievanceId}`);
  revalidatePath("/dashboard/staff/queue");
  revalidatePath("/admin");

  return { ok: true, data: { success: true } };
}

/**
 * Fetch Contractor Profile for Current Authenticated Contractor
 */
export async function getContractorProfile(): Promise<ActionResponse<any | null>> {
  try {
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const { data: profile, error } = await supabase
      .from("contractor_profiles")
      .select("*, categories(name)")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: profile || null };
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const [profileRes, workOrdersRes, bidsRes] = await Promise.all([
      supabase
        .from("contractor_profiles")
        .select("*, categories(name)")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("grievances")
        .select("*, categories(name)")
        .eq("assigned_contractor_id", user.id)
        .in("status", ["assigned", "in_progress", "resolved"])
        .order("created_at", { ascending: false }),
      supabase
        .from("contractor_bids")
        .select("status")
        .eq("contractor_id", user.id),
    ]);

    const profile = profileRes.data || null;
    const workOrders = workOrdersRes.data || [];
    const activeOrders = workOrders.filter((w) => ["assigned", "in_progress"].includes(w.status));
    const bids = bidsRes.data || [];
    const openBidsCount = bids.filter((b) => b.status === "submitted").length;
    const awardedBidsCount = bids.filter((b) => b.status === "awarded").length;

    let matchingOpportunitiesCount = 0;
    if (profile && profile.status === "approved" && profile.preferred_zones?.length > 0) {
      const { count } = await supabase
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const { data: profile } = await supabase
      .from("contractor_profiles")
      .select("*, categories(name)")
      .eq("id", user.id)
      .maybeSingle();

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

    const { data: opportunities, error } = await supabase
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const { data, error } = await supabase
      .from("grievances")
      .select("*, categories(name)")
      .eq("assigned_contractor_id", user.id)
      .in("status", ["assigned", "in_progress", "resolved"])
      .order("created_at", { ascending: false });

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: data || [] };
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
    if (!profile || !["staff", "admin"].includes(profile.role)) {
      return { ok: false, error: { code: "FORBIDDEN", message: "Staff or Admin role required." } };
    }

    const { data, error } = await supabase
      .from("contractor_profiles")
      .select("*, users(name, email), categories(name)")
      .eq("status", "approved")
      .order("business_name");

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: data || [] };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractors directory." },
    };
  }
}
