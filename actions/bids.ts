"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveUserRole } from "@/lib/auth/server-guards";
import { resolveSessionContext } from "@/lib/auth/session-context";
import { isDemoAuthAllowed } from "@/lib/demo-session";
import { isPostgresUuid } from "@/lib/validation/uuid";
import {
  awardDemoBid,
  getDemoContractorBids,
  getDemoGrievanceBids,
  rejectDemoBid,
  submitDemoBid,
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

const bidIdSchema = z.string().refine(
  (val) =>
    isPostgresUuid(val) ||
    (isDemoAuthAllowed() && /^bid-\d+$/.test(val)),
  "Invalid bid ID"
);

const SubmitBidSchema = z.object({
  grievanceId: grievanceIdSchema,
  bidNotes: z.string().trim().min(10, "Proposal notes must be at least 10 characters").max(1000),
});

const AwardBidSchema = z.object({
  bidId: bidIdSchema,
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
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    // Insert bid into contractor_bids
    // RLS policy `bids_contractor_insert` verifies contractor profile status = 'approved'
    // and grievance status = 'triaged'.
    const { data, error } = await ctx.supabase
      .from("contractor_bids")
      .insert({
        contractor_id: ctx.userId,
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

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "contractor") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = submitDemoBid(ctx.user.userId, { grievanceId, bidNotes });
    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath(`/dashboard/contractor/opportunities/${grievanceId}`);
    revalidatePath("/dashboard/contractor/bids");
    revalidatePath(`/dashboard/staff/grievances/${grievanceId}`);

    return { ok: true, data: { bidId: result.bidId } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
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
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    // Verify active staff or admin privileges
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    // Invoke atomic RPC
    const { data, error } = await ctx.supabase.rpc("award_bid", {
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

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "staff" && ctx.user.role !== "admin") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = awardDemoBid({ userId: ctx.user.userId, role: ctx.user.role }, bidId);
    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath(`/dashboard/staff/grievances/${result.grievanceId}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath(`/dashboard/citizen/grievances/${result.grievanceId}`);
    revalidatePath("/dashboard/contractor/work-orders");

    return { ok: true, data: { success: true, grievanceId: result.grievanceId } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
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
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    // Verify active staff or admin privileges
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    if (guard.profile.role === "staff") {
      const { data: bidRow, error: bidFetchError } = await ctx.supabase
        .from("contractor_bids")
        .select("id, grievances!inner(zone)")
        .eq("id", bidId)
        .maybeSingle();

      if (bidFetchError || !bidRow) {
        return {
          ok: false,
          error: {
            code: "FORBIDDEN",
            message: "Bid not found or outside your municipal jurisdiction.",
          },
        };
      }

      const grievanceZone = (
        bidRow as unknown as { grievances?: { zone?: string } }
      ).grievances?.zone;

      if (!grievanceZone) {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Grievance zone could not be verified." },
        };
      }

      const { data: zoneAssignment } = await ctx.supabase
        .from("staff_zone_assignments")
        .select("zone")
        .eq("user_id", ctx.userId)
        .eq("zone", grievanceZone)
        .maybeSingle();

      if (!zoneAssignment) {
        return {
          ok: false,
          error: {
            code: "FORBIDDEN",
            message: "Staff officer does not have jurisdiction over this grievance's zone.",
          },
        };
      }
    }

    const { data: updatedRows, error } = await ctx.supabase
      .from("contractor_bids")
      .update({ status: "rejected" })
      .eq("id", bidId)
      .eq("status", "submitted")
      .select("id");

    if (error) {
      return {
        ok: false,
        error: {
          code: error.code || "REJECT_BID_FAILED",
          message: error.message || "Could not reject bid.",
        },
      };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        ok: false,
        error: {
          code: "REJECT_BID_FAILED",
          message: "Bid could not be rejected (not found, already decided, or unauthorized).",
        },
      };
    }

    revalidatePath("/dashboard/staff/queue");
    return { ok: true, data: { success: true } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "staff" && ctx.user.role !== "admin") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const result = rejectDemoBid({ userId: ctx.user.userId, role: ctx.user.role }, bidId);
    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }

    revalidatePath("/dashboard/staff/queue");
    return { ok: true, data: { success: true } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
}

/**
 * Fetch All Bids Submitted by Current Contractor
 */
export async function getContractorBids(): Promise<ActionResponse<any[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["contractor"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data, error } = await ctx.supabase
        .from("contractor_bids")
        .select("*, grievances(id, zone, description, status, priority, category_id, created_at, categories(name))")
        .eq("contractor_id", ctx.userId)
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
        data: getDemoContractorBids(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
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
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      if (guard.profile.role === "staff") {
        const { data: grievanceRow, error: grievanceErr } = await ctx.supabase
          .from("grievances")
          .select("zone")
          .eq("id", grievanceId)
          .maybeSingle();

        if (grievanceErr || !grievanceRow) {
          return {
            ok: false,
            error: {
              code: "FORBIDDEN",
              message: "Grievance not found or outside your municipal jurisdiction.",
            },
          };
        }

        const { data: zoneAssignment } = await ctx.supabase
          .from("staff_zone_assignments")
          .select("zone")
          .eq("user_id", ctx.userId)
          .eq("zone", grievanceRow.zone)
          .maybeSingle();

        if (!zoneAssignment) {
          return {
            ok: false,
            error: {
              code: "FORBIDDEN",
              message: "Staff officer does not have jurisdiction over this grievance's zone.",
            },
          };
        }
      }

      const { data, error } = await ctx.supabase
        .from("contractor_bids")
        .select("*, contractor_profiles(id, business_name, license_number, trade_category_id)")
        .eq("grievance_id", grievanceId)
        .order("created_at", { ascending: false });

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
      const result = getDemoGrievanceBids(
        { userId: ctx.user.userId, role: ctx.user.role },
        grievanceId
      );
      if (!result.ok) {
        return {
          ok: false,
          error: { code: result.code, message: result.message },
        };
      }
      return { ok: true, data: result.data };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch grievance bids." },
    };
  }
}

