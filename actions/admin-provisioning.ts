"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import { getSupabaseUrl, getSupabaseAnonKey } from "@/lib/supabase/config";
import { generateTemporaryPassword } from "@/lib/auth/password-generator";
import { validateProvisioningEmail } from "@/lib/auth/email-validation";
import { resolveSessionContext } from "@/lib/auth/session-context";
import { getDemoAccountAuditTrail, getDemoManagedUsers } from "@/lib/demo-store";
import { createClient as createSupabaseJsClient } from "@supabase/supabase-js";

// ==============================================================================
// Server-Side Authorization Guard
// ==============================================================================

interface AdminCaller {
  callerId: string;
  callerEmail: string;
  callerName: string;
}

function sanitizePostgrestSearch(raw: string): string {
  return raw
    .trim()
    .replace(/[(),"'*]/g, "")
    .replace(/[\\%_]/g, "\\$&");
}

/**
 * Enforces that the caller is an authenticated, active administrator in `public.users`.
 * Rejects unauthenticated callers, non-admin roles, and suspended or pending-first-login accounts.
 */
async function requireActiveAdmin(): Promise<
  { caller: AdminCaller } | { error: string }
> {
  try {
    if (await hasAuthSessionCookie()) {
      const supabase = await createClient();
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (!authError && user) {
        const adminClient = createAdminClient();
        const { data: profile, error: profileError } = await adminClient
          .from("users")
          .select("id, name, email, role, status, must_change_password")
          .eq("id", user.id)
          .single();

        if (profileError || !profile) {
          return { error: "User account record not found in system." };
        }

        if (profile.role !== "admin") {
          return { error: "Unauthorized: Administrator privileges required." };
        }

        if (profile.status === "suspended") {
          return {
            error: "ACCOUNT_SUSPENDED: Account suspended. Contact system administration.",
          };
        }

        if (profile.status !== "active" || profile.must_change_password) {
          return {
            error:
              "FIRST_LOGIN_REQUIRED: Account requires initial password setup before performing administrative operations.",
          };
        }

        return {
          caller: {
            callerId: profile.id,
            callerEmail: profile.email,
            callerName: profile.name,
          },
        };
      }
    }

    return {
      error:
        "Unauthenticated: Sign in required to perform administrative operations.",
    };
  } catch (err: any) {
    return {
      error:
        err.message ||
        "An unexpected error occurred during administrative authorization.",
    };
  }
}

// ==============================================================================
// 1. Provision Staff Officer Account
// ==============================================================================

export async function provisionOfficer(data: {
  name: string;
  email: string;
  zoneNames?: string[];
}): Promise<{
  success: boolean;
  tempPassword?: string;
  error?: string;
  user?: any;
}> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  const name = data.name?.trim();
  if (!name || name.length < 2) {
    return {
      success: false,
      error: "Full name must be at least 2 characters long.",
    };
  }

  if (name.length > 120) {
    return {
      success: false,
      error: "Full name must be 120 characters or fewer.",
    };
  }

  const emailCheck = validateProvisioningEmail(data.email);
  if (!emailCheck.valid) {
    return {
      success: false,
      error: emailCheck.error,
    };
  }
  const email = emailCheck.email;

  const adminClient = createAdminClient();

  // Ensure email uniqueness in public.users
  const { data: existingUser } = await adminClient
    .from("users")
    .select("id, email")
    .eq("email", email)
    .maybeSingle();

  if (existingUser) {
    return {
      success: false,
      error: "An account with this email address already exists.",
    };
  }

  // Validate requested zone names against public.zones BEFORE creating Auth user
  const requestedZones = Array.isArray(data.zoneNames)
    ? Array.from(new Set(data.zoneNames.map((z) => z.trim())))
    : [];

  if (requestedZones.length > 0) {
    const { data: configuredZones, error: zonesError } = await adminClient
      .from("zones")
      .select("name");

    if (zonesError) {
      return {
        success: false,
        error: zonesError.message || "Failed to validate municipal zones.",
      };
    }

    const allowedZoneNames = new Set((configuredZones || []).map((z) => z.name));
    const invalidZones = requestedZones.filter((z) => !allowedZoneNames.has(z));
    if (invalidZones.length > 0) {
      return {
        success: false,
        error: `INVALID_ZONE: One or more specified municipal zones do not exist (${invalidZones.join(", ")}).`,
      };
    }
  }

  // Generate cryptographically secure temporary password (never stored/logged)
  const tempPassword = generateTemporaryPassword(16);

  // Create user via Supabase Auth Admin API
  const { data: authData, error: authError } =
    await adminClient.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      app_metadata: {
        role: "staff",
        status: "pending_first_login",
        must_change_password: true,
      },
      user_metadata: {
        name,
      },
    });

  if (authError || !authData.user) {
    return {
      success: false,
      error:
        authError?.message ||
        "Failed to create officer account in authentication directory.",
    };
  }

  const newUserId = authData.user.id;

  // Ensure mirror record in public.users is set to pending_first_login
  const { error: upsertError } = await adminClient.from("users").upsert({
    id: newUserId,
    name,
    email,
    role: "staff",
    status: "pending_first_login",
    must_change_password: true,
    confirmed_at: new Date().toISOString(),
  });

  if (upsertError) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return {
      success: false,
      error:
        upsertError.message || "Failed to persist officer profile record.",
    };
  }

  // Relational officer jurisdiction assignment
  if (requestedZones.length > 0) {
    const assignments = requestedZones.map((z) => ({
      user_id: newUserId,
      zone: z,
      assigned_by: caller.callerId,
      assigned_at: new Date().toISOString(),
    }));

    const { error: zoneInsertError } = await adminClient
      .from("staff_zone_assignments")
      .insert(assignments);

    if (zoneInsertError) {
      await adminClient.auth.admin.deleteUser(newUserId);
      return {
        success: false,
        error:
          zoneInsertError.message || "Failed to assign officer jurisdictions.",
      };
    }
  }

  // Append tamper-resistant audit entries (never stores credentials)
  const { error: auditProvisionError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: newUserId,
      action: "officer_provisioned",
      metadata: {
        name,
        email,
        assigned_zones: requestedZones,
      },
    });

  if (auditProvisionError) {
    return {
      success: false,
      error:
        auditProvisionError.message ||
        "Failed to record officer provisioning audit event.",
    };
  }

  const { error: auditTempPwError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: newUserId,
      action: "temporary_password_generated",
      metadata: {
        target_role: "staff",
        method: "offline_admin_provisioning",
      },
    });

  if (auditTempPwError) {
    return {
      success: false,
      error:
        auditTempPwError.message ||
        "Failed to record temporary password generation audit event.",
    };
  }

  return {
    success: true,
    tempPassword,
    user: {
      id: newUserId,
      name,
      email,
      role: "staff",
      status: "pending_first_login",
      must_change_password: true,
      zones: requestedZones,
    },
  };
}

// ==============================================================================
// 2. Provision Additional Administrator (Restricted Reauthentication Flow)
// ==============================================================================

export async function provisionAdmin(data: {
  name: string;
  email: string;
  reauthPassword: string;
}): Promise<{
  success: boolean;
  tempPassword?: string;
  error?: string;
  user?: any;
}> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  // Strict identity reauthentication requirement (unconditional)
  const reauthPassword = data.reauthPassword?.trim();
  if (!reauthPassword) {
    return {
      success: false,
      error:
        "Re-authentication required. Please enter your administrator password to proceed.",
    };
  }

  const authClient = createSupabaseJsClient(
    getSupabaseUrl(),
    getSupabaseAnonKey(),
    {
      auth: { persistSession: false, autoRefreshToken: false },
    }
  );

  const { data: reauthResult, error: reauthError } =
    await authClient.auth.signInWithPassword({
      email: caller.callerEmail,
      password: reauthPassword,
    });

  if (
    reauthError ||
    !reauthResult.user ||
    reauthResult.user.id !== caller.callerId
  ) {
    return {
      success: false,
      error:
        "Re-authentication failed: Incorrect password. Administrator provisioning denied.",
    };
  }

  const name = data.name?.trim();
  if (!name || name.length < 2) {
    return {
      success: false,
      error: "Full name must be at least 2 characters long.",
    };
  }

  if (name.length > 120) {
    return {
      success: false,
      error: "Full name must be 120 characters or fewer.",
    };
  }

  const emailCheck = validateProvisioningEmail(data.email);
  if (!emailCheck.valid) {
    return {
      success: false,
      error: emailCheck.error,
    };
  }
  const email = emailCheck.email;

  const adminClient = createAdminClient();

  const { data: existingUser } = await adminClient
    .from("users")
    .select("id, email")
    .eq("email", email)
    .maybeSingle();

  if (existingUser) {
    return {
      success: false,
      error: "An account with this email address already exists.",
    };
  }

  // Generate cryptographically secure temporary password (never stored/logged)
  const tempPassword = generateTemporaryPassword(16);

  // Create admin account in Supabase Auth
  const { data: authData, error: authError } =
    await adminClient.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      app_metadata: {
        role: "admin",
        status: "pending_first_login",
        must_change_password: true,
      },
      user_metadata: {
        name,
      },
    });

  if (authError || !authData.user) {
    return {
      success: false,
      error:
        authError?.message ||
        "Failed to create administrator account in authentication directory.",
    };
  }

  const newUserId = authData.user.id;

  // Ensure mirror record in public.users
  const { error: upsertError } = await adminClient.from("users").upsert({
    id: newUserId,
    name,
    email,
    role: "admin",
    status: "pending_first_login",
    must_change_password: true,
    confirmed_at: new Date().toISOString(),
  });

  if (upsertError) {
    await adminClient.auth.admin.deleteUser(newUserId);
    return {
      success: false,
      error:
        upsertError.message || "Failed to persist administrator profile record.",
    };
  }

  // Append audit entries (never stores credentials)
  const { error: auditAdminError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: newUserId,
      action: "admin_provisioned",
      metadata: {
        name,
        email,
      },
    });

  if (auditAdminError) {
    return {
      success: false,
      error:
        auditAdminError.message ||
        "Failed to record administrator provisioning audit event.",
    };
  }

  const { error: auditTempPwError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: newUserId,
      action: "temporary_password_generated",
      metadata: {
        target_role: "admin",
        method: "offline_admin_provisioning",
      },
    });

  if (auditTempPwError) {
    return {
      success: false,
      error:
        auditTempPwError.message ||
        "Failed to record temporary password generation audit event.",
    };
  }

  return {
    success: true,
    tempPassword,
    user: {
      id: newUserId,
      name,
      email,
      role: "admin",
      status: "pending_first_login",
      must_change_password: true,
    },
  };
}

// ==============================================================================
// 3. Multi-Layer Account Suspension
// ==============================================================================

export async function suspendAccount(
  userId: string,
  reason?: string
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  if (!userId) {
    return { success: false, error: "User ID is required." };
  }

  const adminClient = createAdminClient();

  const { data: targetUser, error: targetError } = await adminClient
    .from("users")
    .select("id, name, email, role, status, must_change_password, suspended_at, suspended_by")
    .eq("id", userId)
    .single();

  if (targetError || !targetUser) {
    return { success: false, error: "Target user account not found." };
  }

  if (targetUser.status === "suspended") {
    // Idempotent: account is already suspended
    return { success: true };
  }

  // Last Active Administrator Protection
  if (targetUser.role === "admin" && targetUser.status === "active") {
    const { count, error: countError } = await adminClient
      .from("users")
      .select("*", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active")
      .neq("id", userId);

    if (countError || (count !== null && count === 0)) {
      return {
        success: false,
        error: "Cannot suspend the sole remaining active administrator.",
      };
    }
  }

  // Update status in public.users (triggers will also verify last admin lockout)
  const { error: updateError } = await adminClient
    .from("users")
    .update({
      status: "suspended",
      suspended_at: new Date().toISOString(),
      suspended_by: caller.callerId,
    })
    .eq("id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  // Server-side GoTrue Auth ban enforcement (fail-closed with DB rollback on failure)
  const { error: authBanError } = await adminClient.auth.admin.updateUserById(
    userId,
    {
      ban_duration: "876000h",
      app_metadata: {
        role: targetUser.role,
        status: "suspended",
        must_change_password: Boolean(targetUser.must_change_password),
      },
    }
  );

  if (authBanError) {
    await adminClient
      .from("users")
      .update({
        status: targetUser.status,
        suspended_at: targetUser.suspended_at,
        suspended_by: targetUser.suspended_by,
      })
      .eq("id", userId);
    return {
      success: false,
      error:
        authBanError.message ||
        "Failed to revoke authentication access for suspended account.",
    };
  }

  // Append audit entry
  const { error: auditError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: userId,
      action: "account_suspended",
      metadata: {
        target_name: targetUser.name,
        target_email: targetUser.email,
        target_role: targetUser.role,
        reason: reason?.trim() || "Administrative suspension",
      },
    });

  if (auditError) {
    return {
      success: false,
      error: auditError.message || "Failed to record suspension audit entry.",
    };
  }

  return { success: true };
}

// ==============================================================================
// 4. Account Reactivation
// ==============================================================================

export async function reactivateAccount(
  userId: string
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  if (!userId) {
    return { success: false, error: "User ID is required." };
  }

  const adminClient = createAdminClient();

  const { data: targetUser, error: targetError } = await adminClient
    .from("users")
    .select("id, name, email, role, status, must_change_password")
    .eq("id", userId)
    .single();

  if (targetError || !targetUser) {
    return { success: false, error: "Target user account not found." };
  }

  if (targetUser.status !== "suspended") {
    // Idempotent: account is not currently suspended
    return { success: true };
  }

  const restoredStatus = targetUser.must_change_password
    ? "pending_first_login"
    : "active";

  // Remove GoTrue Auth ban first
  const { error: authUnbanError } = await adminClient.auth.admin.updateUserById(
    userId,
    {
      ban_duration: "none",
      app_metadata: {
        role: targetUser.role,
        status: restoredStatus,
        must_change_password: Boolean(targetUser.must_change_password),
      },
    }
  );

  if (authUnbanError) {
    return {
      success: false,
      error:
        authUnbanError.message ||
        "Failed to lift authentication ban for reactivated account.",
    };
  }

  const { error: updateError } = await adminClient
    .from("users")
    .update({
      status: restoredStatus,
      suspended_at: null,
      suspended_by: null,
    })
    .eq("id", userId);

  if (updateError) {
    await adminClient.auth.admin.updateUserById(userId, {
      ban_duration: "876000h",
      app_metadata: {
        role: targetUser.role,
        status: "suspended",
        must_change_password: Boolean(targetUser.must_change_password),
      },
    });
    return { success: false, error: updateError.message };
  }

  // Append audit entry
  const { error: auditError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: userId,
      action: "account_reactivated",
      metadata: {
        target_name: targetUser.name,
        target_email: targetUser.email,
        target_role: targetUser.role,
        restored_status: restoredStatus,
      },
    });

  if (auditError) {
    return {
      success: false,
      error: auditError.message || "Failed to record reactivation audit entry.",
    };
  }

  return { success: true };
}

// ==============================================================================
// 5. Offline Temporary Password Reset
// ==============================================================================

export async function resetTemporaryPassword(
  userId: string
): Promise<{ success: boolean; tempPassword?: string; error?: string }> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  if (!userId) {
    return { success: false, error: "User ID is required." };
  }

  const adminClient = createAdminClient();

  const { data: targetUser, error: targetError } = await adminClient
    .from("users")
    .select("id, name, email, role, status, must_change_password")
    .eq("id", userId)
    .single();

  if (targetError || !targetUser) {
    return { success: false, error: "Target user account not found." };
  }

  if (targetUser.role !== "staff" && targetUser.role !== "admin") {
    return {
      success: false,
      error:
        "Offline temporary password reset is only permitted for staff and administrator accounts.",
    };
  }

  if (targetUser.status === "suspended") {
    return {
      success: false,
      error:
        "Cannot reset password for a suspended account. Reactivate the account first.",
    };
  }

  // Pre-check sole active administrator BEFORE mutating DB or GoTrue credentials
  if (targetUser.role === "admin" && targetUser.status === "active") {
    const { count, error: countError } = await adminClient
      .from("users")
      .select("*", { count: "exact", head: true })
      .eq("role", "admin")
      .eq("status", "active")
      .neq("id", userId);

    if (countError || (count !== null && count === 0)) {
      return {
        success: false,
        error:
          "last_active_admin_lockout: Cannot reset password for the sole remaining active administrator.",
      };
    }
  }

  // Generate cryptographically secure temporary password (never stored/logged)
  const tempPassword = generateTemporaryPassword(16);

  // Update DB status BEFORE GoTrue password mutation so trg_prevent_last_admin_lockout
  // rejects atomically without corrupting GoTrue credentials
  const { error: userUpdateError } = await adminClient
    .from("users")
    .update({
      status: "pending_first_login",
      must_change_password: true,
    })
    .eq("id", userId);

  if (userUpdateError) {
    return { success: false, error: userUpdateError.message };
  }

  // Update password in Supabase Auth Admin API
  const { error: authUpdateError } =
    await adminClient.auth.admin.updateUserById(userId, {
      password: tempPassword,
      app_metadata: {
        role: targetUser.role,
        must_change_password: true,
        status: "pending_first_login",
      },
    });

  if (authUpdateError) {
    await adminClient
      .from("users")
      .update({
        status: targetUser.status,
        must_change_password: targetUser.must_change_password,
      })
      .eq("id", userId);
    return {
      success: false,
      error:
        authUpdateError.message ||
        "Failed to update password in authentication directory.",
    };
  }

  // Append audit entry
  const { error: auditError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: userId,
      action: "temporary_password_reset",
      metadata: {
        target_name: targetUser.name,
        target_email: targetUser.email,
      },
    });

  if (auditError) {
    return {
      success: false,
      error: auditError.message || "Failed to record password reset audit entry.",
    };
  }

  return { success: true, tempPassword };
}

// ==============================================================================
// 6. Relational Officer Jurisdiction Management
// ==============================================================================

export async function updateOfficerJurisdictions(
  userId: string,
  zoneNames: string[]
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  if (!userId) {
    return { success: false, error: "Officer user ID is required." };
  }

  const adminClient = createAdminClient();

  const { data: targetUser, error: targetError } = await adminClient
    .from("users")
    .select("id, name, email, role")
    .eq("id", userId)
    .single();

  if (targetError || !targetUser) {
    return { success: false, error: "Target officer account not found." };
  }

  if (targetUser.role !== "staff") {
    return {
      success: false,
      error: "Jurisdictions can only be assigned to municipal staff officers.",
    };
  }

  // Validate zone names against configured public.zones before invoking atomic RPC
  const uniqueZones = Array.from(
    new Set((zoneNames || []).map((z) => z.trim()))
  );

  if (uniqueZones.length > 0) {
    const { data: configuredZones, error: zonesError } = await adminClient
      .from("zones")
      .select("name");

    if (zonesError) {
      return {
        success: false,
        error: zonesError.message || "Failed to validate municipal zones.",
      };
    }

    const allowedZones = new Set((configuredZones || []).map((z) => z.name));
    const invalidZones = uniqueZones.filter((z) => !allowedZones.has(z));
    if (invalidZones.length > 0) {
      return {
        success: false,
        error: `INVALID_ZONE: One or more specified municipal zones do not exist (${invalidZones.join(", ")}).`,
      };
    }
  }

  // Atomically update jurisdictions inside PostgreSQL transaction via SECURITY DEFINER RPC
  const rpcClient = adminClient as unknown as {
    rpc: (
      fn: string,
      args: Record<string, unknown>
    ) => Promise<{
      data: { added_zones?: string[]; removed_zones?: string[] } | null;
      error: { message?: string } | null;
    }>;
  };

  const { data: rpcResult, error: rpcError } = await rpcClient.rpc(
    "update_officer_jurisdictions",
    {
      p_user_id: userId,
      p_zones: uniqueZones,
      p_assigned_by: caller.callerId,
    }
  );

  if (rpcError) {
    return {
      success: false,
      error: rpcError.message || "Failed to update officer jurisdictions.",
    };
  }

  const addedZones = rpcResult?.added_zones || [];
  const removedZones = rpcResult?.removed_zones || [];

  // Audit additions and removals
  if (addedZones.length > 0) {
    const { error: assignAuditError } = await adminClient
      .from("account_management_audit")
      .insert({
        actor_id: caller.callerId,
        target_user_id: userId,
        action: "zone_assigned",
        metadata: {
          zones: addedZones,
        },
      });

    if (assignAuditError) {
      return {
        success: false,
        error:
          assignAuditError.message ||
          "Failed to record zone assignment audit entry.",
      };
    }
  }

  if (removedZones.length > 0) {
    const { error: removeAuditError } = await adminClient
      .from("account_management_audit")
      .insert({
        actor_id: caller.callerId,
        target_user_id: userId,
        action: "zone_removed",
        metadata: {
          zones: removedZones,
        },
      });

    if (removeAuditError) {
      return {
        success: false,
        error:
          removeAuditError.message ||
          "Failed to record zone removal audit entry.",
      };
    }
  }

  return { success: true };
}

// ==============================================================================
// 7. Permitted Profile Updates
// ==============================================================================

export async function updateStaffProfile(
  userId: string,
  data: { name: string }
): Promise<{ success: boolean; error?: string }> {
  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { success: false, error: authCheck.error };
  }
  const caller = authCheck.caller;

  if (!userId) {
    return { success: false, error: "User ID is required." };
  }

  const name = data.name?.trim();
  if (!name || name.length < 2) {
    return {
      success: false,
      error: "Full name must be at least 2 characters long.",
    };
  }

  if (name.length > 120) {
    return {
      success: false,
      error: "Full name must be 120 characters or fewer.",
    };
  }

  const adminClient = createAdminClient();

  const { data: targetUser, error: targetError } = await adminClient
    .from("users")
    .select("id, name, email, role")
    .eq("id", userId)
    .single();

  if (targetError || !targetUser) {
    return { success: false, error: "Target user account not found." };
  }

  if (targetUser.role !== "staff" && targetUser.role !== "admin") {
    return {
      success: false,
      error: "Only staff and administrator profiles can be modified via this action.",
    };
  }

  const { error: updateError } = await adminClient
    .from("users")
    .update({ name })
    .eq("id", userId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  try {
    await adminClient.auth.admin.updateUserById(userId, {
      user_metadata: { name },
    });
  } catch (err) {
    console.warn("[updateStaffProfile] Auth metadata update warning:", err);
  }

  const { error: auditError } = await adminClient
    .from("account_management_audit")
    .insert({
      actor_id: caller.callerId,
      target_user_id: userId,
      action: "profile_updated",
      metadata: {
        previous_name: targetUser.name,
        new_name: name,
        updated_fields: ["name"],
      },
    });

  if (auditError) {
    return {
      success: false,
      error: auditError.message || "Failed to record profile update audit entry.",
    };
  }

  return { success: true };
}

// ==============================================================================
// 8. Managed Accounts Query with Live Filtering & Jurisdiction Aggregation
// ==============================================================================

export async function getManagedUsers(params?: {
  search?: string;
  tab?: "all" | "officer" | "admin" | "pending" | "suspended";
  page?: number;
  pageSize?: number;
}): Promise<{
  users: any[];
  totalCount: number;
  page: number;
  totalPages: number;
  error?: string;
}> {
  const ctx = await resolveSessionContext();
  if (ctx.mode === "demo") {
    if (ctx.user.role !== "admin") {
      return {
        users: [],
        totalCount: 0,
        page: 1,
        totalPages: 0,
        error: "Unauthorized: Administrator privileges required.",
      };
    }
    return getDemoManagedUsers(params);
  }

  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return {
      users: [],
      totalCount: 0,
      page: 1,
      totalPages: 0,
      error: authCheck.error,
    };
  }

  const adminClient = createAdminClient();
  const page = Math.max(1, params?.page || 1);
  const pageSize = Math.max(1, params?.pageSize || 25);
  const tab = params?.tab || "all";

  let query = adminClient
    .from("users")
    .select(
      "id, name, email, role, status, must_change_password, suspended_at, suspended_by, first_login_at, confirmed_at, created_at, updated_at",
      { count: "exact" }
    );

  // Tab Filtering
  switch (tab) {
    case "officer":
      query = query.eq("role", "staff");
      break;
    case "admin":
      query = query.eq("role", "admin");
      break;
    case "pending":
      query = query
        .in("role", ["staff", "admin"])
        .or("status.eq.pending_first_login,must_change_password.eq.true");
      break;
    case "suspended":
      query = query.in("role", ["staff", "admin"]).eq("status", "suspended");
      break;
    case "all":
    default:
      query = query.in("role", ["staff", "admin"]);
      break;
  }

  // Search filtering (name or email, case-insensitive, sanitized against PostgREST filter injection)
  if (params?.search && params.search.trim()) {
    const q = sanitizePostgrestSearch(params.search);
    if (q) {
      query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%`);
    }
  }

  query = query.order("created_at", { ascending: false });

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  query = query.range(from, to);

  const { data: users, count, error } = await query;

  if (error || !users) {
    console.error("[getManagedUsers] Query error:", error);
    return {
      users: [],
      totalCount: 0,
      page,
      totalPages: 0,
      error: error?.message || "Failed to load managed accounts.",
    };
  }

  const totalCount = count || 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  // Batch join relational staff zone assignments
  const userIds = users.map((u) => u.id);
  const zonesByUser: Record<string, string[]> = {};

  if (userIds.length > 0) {
    const { data: zoneRows } = await adminClient
      .from("staff_zone_assignments")
      .select("user_id, zone")
      .in("user_id", userIds);

    if (zoneRows) {
      for (const row of zoneRows) {
        if (!zonesByUser[row.user_id]) {
          zonesByUser[row.user_id] = [];
        }
        zonesByUser[row.user_id].push(row.zone);
      }
    }
  }

  const enrichedUsers = users.map((u) => ({
    ...u,
    zones: zonesByUser[u.id] || [],
  }));

  return {
    users: enrichedUsers,
    totalCount,
    page,
    totalPages,
  };
}

// ==============================================================================
// 9. Tamper-Resistant Account Audit Trail Query
// ==============================================================================

export async function getAccountAuditTrail(
  userId?: string
): Promise<{ entries: any[] }> {
  const ctx = await resolveSessionContext();
  if (ctx.mode === "demo") {
    if (ctx.user.role !== "admin") {
      return { entries: [] };
    }
    return getDemoAccountAuditTrail(userId);
  }

  const authCheck = await requireActiveAdmin();
  if ("error" in authCheck) {
    return { entries: [] };
  }

  const adminClient = createAdminClient();

  let query = adminClient
    .from("account_management_audit")
    .select("id, actor_id, target_user_id, action, metadata, created_at")
    .order("created_at", { ascending: false });

  if (userId) {
    query = query.eq("target_user_id", userId);
  }

  const { data: entries, error } = await query.limit(100);

  if (error || !entries) {
    console.error("[getAccountAuditTrail] Query error:", error);
    return { entries: [] };
  }

  // Resolve actor and target user names
  const userIds = new Set<string>();
  for (const e of entries) {
    if (e.actor_id) userIds.add(e.actor_id);
    if (e.target_user_id) userIds.add(e.target_user_id);
  }

  const nameMap: Record<string, string> = {};
  if (userIds.size > 0) {
    const { data: nameRows } = await adminClient
      .from("users")
      .select("id, name, email")
      .in("id", Array.from(userIds));

    if (nameRows) {
      for (const r of nameRows) {
        nameMap[r.id] = r.name || r.email;
      }
    }
  }

  const enrichedEntries = entries.map((e) => ({
    ...e,
    actor_name: e.actor_id
      ? nameMap[e.actor_id] || "System Administrator"
      : "System",
    target_name: e.target_user_id
      ? nameMap[e.target_user_id] || "Unknown User"
      : null,
  }));

  return { entries: enrichedEntries };
}
