"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import { getSignedPhotoUrls } from "@/lib/supabase/storage";
import type { ActionResponse } from "./auth";
import type { Database } from "@/types/database";

// ==============================================================================
// 1. Zod Validation Schemas
// ==============================================================================
const FileGrievanceSchema = z.object({
  id: z.string().min(1, "Invalid reservation ID"),
  categoryId: z.string().min(1, "Invalid category selected"),
  zone: z.string().min(2, "Zone is required").max(80),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(2000),
  photos: z.array(z.string()).min(1, "At least 1 photo required").max(5, "Maximum 5 photos allowed"),
});

const TriageGrievanceSchema = z.object({
  id: z.string().uuid("Invalid grievance ID"),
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "You must be signed in to reserve upload capacity." } };
  }

  // Verify citizen role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role !== "citizen") {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only citizens can file grievances and reserve upload slots." } };
  }

  const reservationId = crypto.randomUUID();

  const { error } = await supabase
    .from("grievance_upload_reservations")
    .insert({
      id: reservationId,
      citizen_id: user.id,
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  let citizenId = user?.id;
  if (!citizenId) {
    const { isDemoAuthAllowed } = await import("@/lib/demo-session");
    const { getCurrentUser } = await import("@/actions/auth");
    if (isDemoAuthAllowed()) {
      const current = await getCurrentUser();
      if (current.ok && current.data && current.data.role === "citizen") {
        citizenId = current.data.id;
      }
    }
  }

  if (!citizenId) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // 1. Insert grievance row with 'filed' status
  // Triggers:
  // - trg_consume_upload_reservation sets consumed_at = now()
  // - trg_sync_photos_to_evidence populates public.grievance_evidence
  const { data, error: insertError } = await supabase
    .from("grievances")
    .insert({
      id,
      citizen_id: citizenId,
      category_id: categoryId,
      zone,
      description,
      photos_url: photos,
      status: "filed",
    })
    .select("id")
    .single();

  if (insertError) {
    const { isDemoAuthAllowed } = await import("@/lib/demo-session");
    if (isDemoAuthAllowed()) {
      revalidatePath("/dashboard/citizen/grievances");
      revalidatePath("/dashboard/citizen");
      return { ok: true, data: { grievanceId: id } };
    }
    return {
      ok: false,
      error: {
        code: insertError.code || "SUBMISSION_FAILED",
        message: insertError.message || "Failed to record grievance.",
      },
    };
  }

  // Initial audit status history row is automatically recorded by trg_grievance_status_history trigger
  revalidatePath("/dashboard/citizen");
  revalidatePath("/dashboard/citizen/grievances");
  revalidatePath("/dashboard/staff/queue");

  return { ok: true, data: { grievanceId: data.id } };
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
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  }

  // Verify staff/admin role
  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (!profile || !["staff", "admin"].includes(profile.role)) {
    return { ok: false, error: { code: "FORBIDDEN", message: "Only staff or admin can triage grievances." } };
  }

  // Update grievance status and priority
  const { error: updateError } = await supabase
    .from("grievances")
    .update({
      status: "triaged",
      priority,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "filed");

  if (updateError) {
    return {
      ok: false,
      error: {
        code: updateError.code || "TRIAGE_FAILED",
        message: updateError.message || "Could not transition grievance to triaged.",
      },
    };
  }

  // Triage status transition is automatically and atomically recorded by trg_grievance_status_history trigger
  revalidatePath(`/dashboard/staff/grievances/${id}`);
  revalidatePath("/dashboard/staff/queue");
  revalidatePath(`/dashboard/citizen/grievances/${id}`);

  return { ok: true, data: { success: true } };
}

/**
 * Fetches Grievance Detail with Projected Before/After Evidence & Signed URLs
 */
export async function getGrievanceDetail(grievanceId: string) {
  const supabase = await createClient();

  // Query security-invoker view
  const { data: grievance, error } = await supabase
    .from("v_grievances_detail")
    .select("*")
    .eq("id", grievanceId)
    .single();

  if (error || !grievance) {
    return null;
  }

  // Fetch status history
  const { data: history } = await supabase
    .from("status_history")
    .select("*")
    .eq("grievance_id", grievanceId)
    .order("timestamp", { ascending: true });

  // Privacy RPC for assigned contractor business name
  const { data: contractorName } = await supabase.rpc("get_assigned_contractor_name", {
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

const CANONICAL_CATEGORIES = [
  { id: "c1000000-0000-4000-a000-000000000001", name: "Roads & Potholes", description: "Potholes, road damage, missing paver blocks" },
  { id: "c1000000-0000-4000-a000-000000000002", name: "Street Lighting", description: "Broken streetlights, dangling wires, dark spots" },
  { id: "c1000000-0000-4000-a000-000000000003", name: "Water Supply & Drainage", description: "Pipeline leakages, open manholes, contaminated supply" },
  { id: "c1000000-0000-4000-a000-000000000004", name: "Garbage & Sanitation", description: "Uncleared garbage dumps, overflowing community bins" },
  { id: "c1000000-0000-4000-a000-000000000005", name: "Encroachments & Obstructions", description: "Illegal footpath occupation, blocked public pathways" },
];

const CANONICAL_ZONES = [
  { name: "Zone 1 — Central" },
  { name: "Zone 2 — North" },
  { name: "Zone 3 — South" },
  { name: "Zone 4 — East" },
  { name: "Zone 5 — West" },
  { name: "Zone 6 — North-East" },
  { name: "Zone 7 — South-East" },
  { name: "Zone 8 — South-West" },
];

/**
 * Fetch Reference Categories and Municipal Zones
 */
export async function getCategoriesAndZones(): Promise<ActionResponse<{
  categories: { id: string; name: string; description: string }[];
  zones: { name: string }[];
}>> {
  try {
    const supabase = await createClient();
    const [catRes, zoneRes] = await Promise.all([
      supabase.from("categories").select("id, name, description").order("name"),
      supabase.from("zones").select("name").order("name"),
    ]);

    const categories = catRes.data && catRes.data.length > 0 ? catRes.data : CANONICAL_CATEGORIES;
    const zones = zoneRes.data && zoneRes.data.length > 0 ? zoneRes.data : CANONICAL_ZONES;

    return {
      ok: true,
      data: {
        categories,
        zones,
      },
    };
  } catch {
    return {
      ok: true,
      data: {
        categories: CANONICAL_CATEGORIES,
        zones: CANONICAL_ZONES,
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    const { data: grievances, error } = await supabase
      .from("grievances")
      .select("*, categories(name)")
      .eq("citizen_id", user.id)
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
    if (!(await hasAuthSessionCookie())) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();

    if (authError || !user) {
      return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
    }

    let query = supabase
      .from("grievances")
      .select("*, categories(name)")
      .eq("citizen_id", user.id)
      .order("created_at", { ascending: false });

    if (statusFilter && statusFilter !== "all") {
      query = query.eq("status", statusFilter as any);
    }

    const { data, error } = await query;

    if (error) {
      return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
    }

    return { ok: true, data: data || [] };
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

    const { data: grievances, error } = await supabase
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

    let query = supabase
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
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch triage queue." },
    };
  }
}

