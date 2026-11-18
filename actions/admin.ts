"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import type { ActionResponse } from "./auth";

const ContractorDecisionSchema = z.object({
  contractorId: z.string().uuid("Invalid contractor ID"),
  reason: z.string().min(10, "Rejection reason must be at least 10 characters").max(500).optional(),
});

/**
 * Fetch Municipal Observability Metrics
 * Invokes security-definer RPC public.admin_get_metrics()
 * RLS / NULL-safe authorization check enforces admin role.
 */
export async function getAdminMetrics(): Promise<ActionResponse<{
  open_count: number;
  triaged_count: number;
  assigned_count: number;
  in_progress_count: number;
  resolved_count: number;
  overdue_count: number;
  pending_verifications_count: number;
  active_contractors_count: number;
  avg_resolution_hours: number;
}>> {
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  const { data, error } = await supabase.rpc("admin_get_metrics");

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "METRICS_FETCH_FAILED",
        message: error.message || "Failed to load administrative metrics.",
      },
    };
  }

  const metricsRow = Array.isArray(data) && data.length > 0 ? data[0] : null;

  const [pendingRes, activeRes] = await Promise.all([
    supabase
      .from("contractor_profiles")
      .select("*", { count: "exact", head: true })
      .eq("status", "pending"),
    supabase
      .from("contractor_profiles")
      .select("*", { count: "exact", head: true })
      .eq("status", "approved"),
  ]);

  const pending_verifications_count = pendingRes.count || 0;
  const active_contractors_count = activeRes.count || 0;

  if (!metricsRow) {
    return {
      ok: true,
      data: {
        open_count: 0,
        triaged_count: 0,
        assigned_count: 0,
        in_progress_count: 0,
        resolved_count: 0,
        overdue_count: 0,
        pending_verifications_count,
        active_contractors_count,
        avg_resolution_hours: 0,
      },
    };
  }

  // Parse average resolution interval into hours if present
  let avgHours = 0;
  if (metricsRow.avg_resolution_interval) {
    const raw = String(metricsRow.avg_resolution_interval);
    const hoursMatch = raw.match(/(\d+)\s*hours?/i);
    const daysMatch = raw.match(/(\d+)\s*days?/i);
    if (hoursMatch) avgHours += parseInt(hoursMatch[1], 10);
    if (daysMatch) avgHours += parseInt(daysMatch[1], 10) * 24;
  }

  return {
    ok: true,
    data: {
      open_count: Number(metricsRow.filed_count || 0),
      triaged_count: Number(metricsRow.triaged_count || 0),
      assigned_count: Number(metricsRow.assigned_count || 0),
      in_progress_count: Number(metricsRow.in_progress_count || 0),
      resolved_count: Number(metricsRow.resolved_count || 0),
      overdue_count: Number(metricsRow.overdue_count || 0),
      pending_verifications_count,
      active_contractors_count,
      avg_resolution_hours: avgHours,
    },
  };
}

/**
 * Approve Contractor Profile (Admin only)
 */
export async function approveContractor(input: { contractorId: string }): Promise<ActionResponse<{ success: boolean }>> {
  const parse = ContractorDecisionSchema.safeParse(input);

  if (!parse.success) {
    return { ok: false, error: { code: "VALIDATION_ERROR", message: "Invalid contractor ID." } };
  }

  const { contractorId } = parse.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify administrator role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Administrator privileges required." } };
  }

  const { error } = await supabase
    .from("contractor_profiles")
    .update({
      status: "approved",
      approved_by: user.id,
      approved_at: new Date().toISOString(),
      rejection_reason: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", contractorId)
    .eq("status", "pending");

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "APPROVAL_FAILED",
        message: error.message || "Failed to approve contractor profile.",
      },
    };
  }

  revalidatePath("/admin/contractors");
  revalidatePath("/admin");
  revalidatePath(`/dashboard/contractor/onboarding`);

  return { ok: true, data: { success: true } };
}

/**
 * Reject Contractor Profile (Admin only)
 */
export async function rejectContractor(input: {
  contractorId: string;
  reason: string;
}): Promise<ActionResponse<{ success: boolean }>> {
  const parse = ContractorDecisionSchema.safeParse(input);

  if (!parse.success || !input.reason) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Rejection reason (at least 10 characters) is required.",
      },
    };
  }

  const { contractorId, reason } = parse.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify administrator role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Administrator privileges required." } };
  }

  const { error } = await supabase
    .from("contractor_profiles")
    .update({
      status: "rejected",
      rejection_reason: reason,
      approved_by: null,
      approved_at: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", contractorId)
    .eq("status", "pending");

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "REJECTION_FAILED",
        message: error.message || "Failed to reject contractor profile.",
      },
    };
  }

  revalidatePath("/admin/contractors");
  revalidatePath("/admin");
  revalidatePath(`/dashboard/contractor/onboarding`);

  return { ok: true, data: { success: true } };
}

/**
 * Fetch All Contractor Profiles for Admin Verification Queue
 */
export async function getAdminContractors(): Promise<ActionResponse<{
  pending: any[];
  approved: any[];
  rejected: any[];
  all: any[];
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

    const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") {
      return { ok: false, error: { code: "FORBIDDEN", message: "Admin role required." } };
    }

    const { data: contractors, error } = await supabase
      .from("contractor_profiles")
      .select("*, users(name, email), categories(name)")
      .order("created_at", { ascending: false });

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    const list = contractors || [];
    return {
      ok: true,
      data: {
        pending: list.filter((c) => c.status === "pending"),
        approved: list.filter((c) => c.status === "approved"),
        rejected: list.filter((c) => c.status === "rejected"),
        all: list,
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to load contractors for verification." },
    };
  }
}

/**
 * Fetch Users for Admin Governance Directory
 */
export async function getAdminUsers(params?: {
  search?: string;
  page?: number;
  pageSize?: number;
}): Promise<ActionResponse<{ users: any[]; total: number }>> {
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
    if (profile?.role !== "admin") {
      return { ok: false, error: { code: "FORBIDDEN", message: "Admin role required." } };
    }

    let query = supabase
      .from("users")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false });

    if (params?.search && params.search.trim()) {
      const q = params.search.trim();
      query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,role.ilike.%${q}%`);
    }

    const page = params?.page || 1;
    const pageSize = params?.pageSize || 25;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    query = query.range(from, to);

    const { data, count, error } = await query;

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return {
      ok: true,
      data: {
        users: data || [],
        total: count || 0,
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch user directory." },
    };
  }
}

/**
 * Fetch Supervisory City-Wide Grievances for Admin Oversight Ledger
 */
export async function getAdminGrievances(params?: {
  search?: string;
  zone?: string;
  status?: string;
}): Promise<ActionResponse<any[]>> {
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
    if (profile?.role !== "admin") {
      return { ok: false, error: { code: "FORBIDDEN", message: "Admin role required." } };
    }

    let query = supabase
      .from("grievances")
      .select("*, categories(name)")
      .order("created_at", { ascending: false });

    if (params?.zone && params.zone !== "all") {
      query = query.eq("zone", params.zone);
    }
    if (params?.status && params.status !== "all") {
      query = query.eq("status", params.status as any);
    }

    const { data, error } = await query;

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    let results = data || [];
    if (params?.search && params.search.trim()) {
      const q = params.search.toLowerCase();
      results = results.filter((g: any) =>
        g.description?.toLowerCase().includes(q) ||
        g.id?.toLowerCase().includes(q) ||
        g.zone?.toLowerCase().includes(q)
      );
    }

    return { ok: true, data: results };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to load grievance ledger." },
    };
  }
}
