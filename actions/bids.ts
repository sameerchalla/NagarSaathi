"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import type { ActionResponse } from "./auth";

// ==============================================================================
// 1. Zod Validation Schemas
// ==============================================================================
const SubmitBidSchema = z.object({
  grievanceId: z.string().uuid("Invalid grievance ID"),
  bidNotes: z.string().trim().min(10, "Proposal notes must be at least 10 characters").max(1000),
});

const AwardBidSchema = z.object({
  bidId: z.string().uuid("Invalid bid ID"),
});

// ==============================================================================
// 2. Bid Server Actions
// ==============================================================================

/**
 * Submit a Contractor Bid for a triaged grievance.
 * Enforces: approved contractor status, matching trade category, preferred zones.
 */
export async function submitBid(input: {
  grievanceId: string;
  bidNotes: string;
}): Promise<ActionResponse<{ bidId: string }>> {
  const parse = SubmitBidSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid bid submission data.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { grievanceId, bidNotes } = parse.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Insert bid into contractor_bids
  // RLS policy `bids_contractor_insert` verifies contractor profile status = 'approved'
  // and grievance status = 'triaged'.
  const { data, error } = await supabase
    .from("contractor_bids")
    .insert({
      contractor_id: user.id,
      grievance_id: grievanceId,
      bid_notes: bidNotes,
      status: "submitted",
    })
    .select("id")
    .single();

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "BID_SUBMISSION_FAILED",
        message: error.message || "Failed to submit contractor bid.",
      },
    };
  }

  revalidatePath(`/dashboard/contractor/opportunities/${grievanceId}`);
  revalidatePath("/dashboard/contractor/bids");
  revalidatePath(`/dashboard/staff/grievances/${grievanceId}`);

  return { ok: true, data: { bidId: data.id } };
}

/**
 * Award Bid (Staff / Admin only)
 * Atomically invokes RPC public.award_bid(p_bid_id)
 * Pessimistic lock prevents race conditions:
 * - Winning bid -> 'awarded'
 * - Sibling bids -> 'rejected'
 * - Grievance -> 'assigned' + assigned_contractor_id
 * - Appends status_history('assigned')
 */
export async function awardBid(input: { bidId: string }): Promise<ActionResponse<{ success: boolean; grievanceId?: string }>> {
  const parse = AwardBidSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid bid ID.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { bidId } = parse.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify staff or admin privileges
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (!profile || !["staff", "admin"].includes(profile.role)) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only staff or admin can award bids." } };
  }

  // Invoke atomic RPC
  const { data, error } = await supabase.rpc("award_bid", {
    p_bid_id: bidId,
  });

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "AWARD_BID_FAILED",
        message: error.message || "Could not award bid.",
      },
    };
  }

  const result = data as { success: boolean; grievance_id?: string; contractor_id?: string };

  if (result?.grievance_id) {
    revalidatePath(`/dashboard/staff/grievances/${result.grievance_id}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath(`/dashboard/citizen/grievances/${result.grievance_id}`);
    revalidatePath("/dashboard/contractor/work-orders");
  }

  return { ok: true, data: { success: true, grievanceId: result?.grievance_id } };
}

/**
 * Reject Bid (Staff / Admin only)
 */
export async function rejectBid(input: { bidId: string }): Promise<ActionResponse<{ success: boolean }>> {
  const parse = AwardBidSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid bid ID.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { bidId } = parse.data;
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify staff or admin privileges
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (!profile || !["staff", "admin"].includes(profile.role)) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only staff or admin can reject bids." } };
  }

  const { error } = await supabase
    .from("contractor_bids")
    .update({ status: "rejected" })
    .eq("id", bidId)
    .eq("status", "submitted");

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "REJECT_BID_FAILED",
        message: error.message || "Could not reject bid.",
      },
    };
  }

  revalidatePath("/dashboard/staff/queue");
  return { ok: true, data: { success: true } };
}

/**
 * Fetch All Bids Submitted by Current Contractor
 */
export async function getContractorBids(): Promise<ActionResponse<any[]>> {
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
      .from("contractor_bids")
      .select("*, grievances(id, zone, description, status, priority, category_id, created_at, categories(name))")
      .eq("contractor_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: data || [] };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch contractor bids." },
    };
  }
}

/**
 * Fetch Bids for a Specific Grievance (Staff / Admin Evaluation)
 */
export async function getGrievanceBids(grievanceId: string): Promise<ActionResponse<any[]>> {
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
      .from("contractor_bids")
      .select("*, contractor_profiles(id, business_name, license_number, trade_category_id)")
      .eq("grievance_id", grievanceId)
      .order("created_at", { ascending: false });

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: data || [] };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch grievance bids." },
    };
  }
}

