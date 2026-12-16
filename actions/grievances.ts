"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getSignedPhotoUrls } from "@/lib/supabase/storage";
import { requireActiveUserRole } from "@/lib/auth/server-guards";
import { resolveSessionContext } from "@/lib/auth/session-context";
import { isDemoAuthAllowed } from "@/lib/demo-session";
import { isPostgresUuid, postgresUuidSchema } from "@/lib/validation/uuid";
import {
  createDemoUploadReservation,
  fileDemoGrievance,
  getDemoCategoriesAndZones,
  getDemoCitizenDashboardData,
  getDemoCitizenGrievances,
  getDemoGrievanceDetail,
  getDemoStaffDashboardData,
  getDemoStaffQueue,
  triageDemoGrievance,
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

const FileGrievanceSchema = z.object({
  id: z.string().min(1, "Invalid reservation ID"),
  categoryId: postgresUuidSchema("Invalid category selected"),
  zone: z.string().min(2, "Zone is required").max(80),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2000),
  photos: z.array(z.string()).min(1, "At least 1 photo required").max(5, "Maximum 5 photos allowed"),
});

const TriageGrievanceSchema = z.object({
  id: grievanceIdSchema,
  priority: z.enum(["low", "medium", "high", "critical"]),
  notes: z.string().max(1000).optional(),
});

// ==============================================================================
// 2. Grievance Server Actions
// ==============================================================================

/**
 * Creates an intake upload reservation slot before file binary transfer.
 * Protected by pg_advisory_xact_lock rate limiting (max 5 active unsubmitted reservations per citizen).
 */
export async function createUploadReservation(): Promise<ActionResponse<{ reservationId: string }>> {
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    // Verify active citizen role
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["citizen"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    const reservationId = crypto.randomUUID();

    const { error } = await ctx.supabase
      .from("grievance_upload_reservations")
      .insert({
        id: reservationId,
        citizen_id: ctx.userId,
      });

    if (error) {
      return {
        ok: false,
        error: {
          code: error.code || "RESERVATION_FAILED",
          message: error.message || "Failed to create upload reservation.",
        },
      };
    }

    return { ok: true, data: { reservationId } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "citizen") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }
    const result = createDemoUploadReservation(ctx.user.userId);
    return { ok: true, data: result };
  }

  return {
    ok: false,
    error: { code: "UNAUTHENTICATED", message: "You must be signed in to reserve upload capacity." },
  };
}

/**
 * Files a new grievance record.
 * Automatically consumes the upload reservation and synchronizes photos to grievance_evidence.
 */
export async function fileGrievance(input: {
  id: string;
  categoryId: string;
  zone: string;
  description: string;
  photos: string[];
}): Promise<ActionResponse<{ grievanceId: string }>> {
  const parse = FileGrievanceSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid submission data.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { id, categoryId, zone, description, photos } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["citizen"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    // 1. Insert grievance row with 'filed' status
    // Triggers:
    // - trg_consume_upload_reservation sets consumed_at = now()
    // - trg_sync_photos_to_evidence populates public.grievance_evidence
    const { data, error: insertError } = await ctx.supabase
      .from("grievances")
      .insert({
        id,
        citizen_id: ctx.userId,
        category_id: categoryId,
        zone,
        description,
        photos_url: photos,
        status: "filed",
      })
      .select("id")
      .single();

    if (insertError) {
      return {
        ok: false,
        error: {
          code: insertError.code || "SUBMISSION_FAILED",
          message: insertError.message || "Failed to record grievance.",
        },
      };
    }

    revalidatePath("/dashboard/citizen");
    revalidatePath("/dashboard/citizen/grievances");
    revalidatePath("/dashboard/staff/queue");

    return { ok: true, data: { grievanceId: data.id } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "citizen") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const demoResult = fileDemoGrievance(ctx.user.userId, {
      id,
      categoryId,
      zone,
      description,
      photos,
    });

    if (!demoResult.ok) {
      return {
        ok: false,
        error: { code: demoResult.code, message: demoResult.message },
      };
    }

    revalidatePath("/dashboard/citizen");
    revalidatePath("/dashboard/citizen/grievances");
    revalidatePath("/dashboard/staff/queue");

    return { ok: true, data: { grievanceId: demoResult.grievanceId } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
}

/**
 * Triage Grievance (Staff / Admin only)
 * Transitions status from 'filed' to 'triaged' and assigns priority level.
 */
export async function triageGrievance(input: {
  id: string;
  priority: "low" | "medium" | "high" | "critical";
  notes?: string;
}): Promise<ActionResponse<{ success: boolean }>> {
  const parse = TriageGrievanceSchema.safeParse(input);

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid priority selection.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { id, priority, notes } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    // Verify active staff/admin role
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    if (guard.profile.role === "staff") {
      const { data: grievanceRow, error: grievanceErr } = await ctx.supabase
        .from("grievances")
        .select("zone")
        .eq("id", id)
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

    // Update grievance status and priority
    const { data: updatedRows, error: updateError } = await ctx.supabase
      .from("grievances")
      .update({
        status: "triaged",
        priority,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("status", "filed")
      .select("id");

    if (updateError) {
      return {
        ok: false,
        error: {
          code: updateError.code || "TRIAGE_FAILED",
          message: updateError.message || "Could not transition grievance to triaged.",
        },
      };
    }

    if (!updatedRows || updatedRows.length === 0) {
      return {
        ok: false,
        error: {
          code: "TRIAGE_FAILED",
          message: "Grievance could not be triaged (not found, already triaged, or unauthorized).",
        },
      };
    }

    // Triage status transition is automatically and atomically recorded by trg_grievance_status_history trigger
    revalidatePath(`/dashboard/staff/grievances/${id}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath(`/dashboard/citizen/grievances/${id}`);

    return { ok: true, data: { success: true } };
  }

  if (ctx.mode === "demo") {
    if (ctx.user.role !== "staff" && ctx.user.role !== "admin") {
      return {
        ok: false,
        error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
      };
    }

    const demoResult = triageDemoGrievance(
      { userId: ctx.user.userId, role: ctx.user.role },
      { id, priority, notes }
    );

    if (!demoResult.ok) {
      return {
        ok: false,
        error: { code: demoResult.code, message: demoResult.message },
      };
    }

    revalidatePath(`/dashboard/staff/grievances/${id}`);
    revalidatePath("/dashboard/staff/queue");
    revalidatePath(`/dashboard/citizen/grievances/${id}`);

    return { ok: true, data: { success: true } };
  }

  return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
}

/**
 * Fetches Grievance Detail with Projected Before/After Evidence & Signed URLs
 */
export async function getGrievanceDetail(grievanceId: string) {
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    // Query security-invoker view
    const { data: grievance, error } = await ctx.supabase
      .from("v_grievances_detail")
      .select("*")
      .eq("id", grievanceId)
      .single();

    if (error || !grievance) {
      return null;
    }

    // Fetch status history
    const { data: history } = await ctx.supabase
      .from("status_history")
      .select("*")
      .eq("grievance_id", grievanceId)
      .order("timestamp", { ascending: true });

    // Privacy RPC for assigned contractor business name
    const { data: contractorName } = await ctx.supabase.rpc("get_assigned_contractor_name", {
      p_grievance_id: grievanceId,
    });

    // Mint signed URLs for private images
    const signedIntake = await getSignedPhotoUrls("grievance-photos", grievance.photos_url || []);
    const signedBefore = await getSignedPhotoUrls("fix-photos", (grievance.before_photos_url as string[]) || []);
    const signedAfter = await getSignedPhotoUrls("fix-photos", (grievance.after_photos_url as string[]) || []);

    return {
      ...grievance,
      assigned_contractor_name: contractorName || null,
      signed_photos: signedIntake,
      signed_before_photos: signedBefore,
      signed_after_photos: signedAfter,
      history: history || [],
    };
  }

  if (ctx.mode === "demo") {
    return getDemoGrievanceDetail(grievanceId, {
      userId: ctx.user.userId,
      role: ctx.user.role,
    });
  }

  return null;
}

/**
 * Fetch Reference Categories and Municipal Zones
 * Queries authoritative database tables without injecting synthetic UUIDs or fabricated zones.
 * Authoritative categories (PRD §1.2):
 * 1. Roads & Potholes
 * 2. Streetlights & Electrical
 * 3. Water Supply & Leakage
 * 4. Sewage & Drainage
 * 5. Garbage & Sanitation
 * 6. Parks & Public Spaces
 */
export async function getCategoriesAndZones(): Promise<ActionResponse<{
  categories: { id: string; name: string; description: string }[];
  zones: { name: string }[];
}>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "demo") {
      return {
        ok: true,
        data: getDemoCategoriesAndZones(),
      };
    }

    const supabase = ctx.mode === "supabase" ? ctx.supabase : await createClient();
    const [catRes, zoneRes] = await Promise.all([
      supabase.from("categories").select("id, name, description").order("name"),
      supabase.from("zones").select("name").order("name"),
    ]);

    if (catRes.error) {
      console.warn("[Reference Data] Categories fetch error:", catRes.error.message);
    }
    if (zoneRes.error) {
      console.warn("[Reference Data] Zones fetch error:", zoneRes.error.message);
    }

    return {
      ok: true,
      data: {
        categories: catRes.data || [],
        zones: zoneRes.data || [],
      },
    };
  } catch (err: any) {
    return {
      ok: false,
      error: {
        code: "FETCH_FAILED",
        message: err?.message || "Failed to fetch municipal reference categories and zones.",
      },
    };
  }
}

/**
 * Fetch Citizen Dashboard Overview Data
 */
export async function getCitizenDashboardData(): Promise<ActionResponse<{
  myGrievances: any[];
  stats: { openCount: number; inProgressCount: number; resolvedCount: number };
}>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["citizen"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data: grievances, error } = await ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .eq("citizen_id", ctx.userId)
        .order("created_at", { ascending: false });

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      const list = grievances || [];
      const openCount = list.filter((g) => ["filed", "triaged", "assigned"].includes(g.status)).length;
      const inProgressCount = list.filter((g) => g.status === "in_progress").length;
      const resolvedCount = list.filter((g) => g.status === "resolved").length;

      return {
        ok: true,
        data: {
          myGrievances: list,
          stats: { openCount, inProgressCount, resolvedCount },
        },
      };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "citizen") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoCitizenDashboardData(ctx.user.userId),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch citizen dashboard data." },
    };
  }
}

/**
 * Fetch Citizen Grievances List
 */
export async function getCitizenGrievances(statusFilter = "all"): Promise<ActionResponse<any[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["citizen"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      let query = ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .eq("citizen_id", ctx.userId)
        .order("created_at", { ascending: false });

      if (statusFilter && statusFilter !== "all") {
        query = query.eq("status", statusFilter as any);
      }

      const { data, error } = await query;

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return { ok: true, data: data || [] };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "citizen") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return {
        ok: true,
        data: getDemoCitizenGrievances(ctx.user.userId, statusFilter),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch citizen grievances." },
    };
  }
}

/**
 * Fetch Municipal Staff Dashboard Overview Data
 */
export async function getStaffDashboardData(): Promise<ActionResponse<{
  filedCount: number;
  triagedCount: number;
  assignedCount: number;
  inProgressCount: number;
  resolvedCount: number;
  overdueCount: number;
  urgentGrievances: any[];
}>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data: grievances, error } = await ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .order("created_at", { ascending: false });

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      const list = grievances || [];
      const filedCount = list.filter((g) => g.status === "filed").length;
      const triagedCount = list.filter((g) => g.status === "triaged").length;
      const assignedCount = list.filter((g) => g.status === "assigned").length;
      const inProgressCount = list.filter((g) => g.status === "in_progress").length;
      const resolvedCount = list.filter((g) => g.status === "resolved").length;

      // Overdue calculation
      const now = Date.now();
      const overdueList = list.filter((g) => {
        if (g.status === "resolved") return false;
        const createdTime = new Date(g.created_at).getTime();
        const slaHours = g.priority === "critical" ? 12 : g.priority === "high" ? 24 : g.priority === "medium" ? 48 : 72;
        return now > createdTime + slaHours * 3600 * 1000;
      });

      // Urgent grievances shortlist
      const urgent = list
        .filter((g) => g.status !== "resolved")
        .slice(0, 5);

      return {
        ok: true,
        data: {
          filedCount,
          triagedCount,
          assignedCount,
          inProgressCount,
          resolvedCount,
          overdueCount: overdueList.length,
          urgentGrievances: urgent,
        },
      };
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
        data: getDemoStaffDashboardData(),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch staff dashboard data." },
    };
  }
}

/**
 * Fetch Staff Triage Queue with Joined Relations
 */
export async function getStaffQueue(params?: {
  search?: string;
  zone?: string;
  categoryId?: string;
  priority?: string;
  status?: string;
}): Promise<ActionResponse<any[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      let query = ctx.supabase
        .from("grievances")
        .select("*, categories(name)")
        .order("created_at", { ascending: false });

      if (params?.zone && params.zone !== "all") {
        query = query.eq("zone", params.zone);
      }
      if (params?.categoryId && params.categoryId !== "all") {
        query = query.eq("category_id", params.categoryId);
      }
      if (params?.priority && params.priority !== "all") {
        query = query.eq("priority", params.priority as any);
      }
      if (params?.status && params.status !== "all" && params.status !== "pending_action") {
        query = query.eq("status", params.status as any);
      } else if (params?.status === "pending_action") {
        query = query.in("status", ["filed", "triaged"]);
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
        data: getDemoStaffQueue(params),
      };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch triage queue." },
    };
  }
}

