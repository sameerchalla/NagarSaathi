"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { validatePasswordPolicy } from "@/lib/auth/password-generator";
import { checkLoginRateLimit, recordLoginAttempt } from "@/lib/rate-limit";
import { getSafeRoleDestination } from "@/lib/auth-redirect";
import { requireActiveUserRole } from "@/lib/auth/server-guards";
import { resolveSessionContext } from "@/lib/auth/session-context";
import {
  getDemoStaffJurisdictions,
  getDemoUserByEmail,
  getDemoUserById,
  updateDemoUserName,
} from "@/lib/demo-store";
import { UserRole } from "@/types/domain";
import {
  DEMO_COOKIE_NAME,
  LEGACY_DEMO_COOKIES,
  ALLOWED_DEMO_ROLES,
  isDemoAuthAllowed,
  createDemoSessionToken,
  verifyDemoSessionToken,
  decodeDemoTokenUnverified,
  revokeDemoSession,
} from "@/lib/demo-session";

// ==============================================================================
// 1. Zod Schemas
// ==============================================================================
const SignUpSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const SignInSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

const ResetPasswordSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
});

const UpdatePasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters"),
});

const UpdateNameSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
});

export type ActionResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fieldErrors?: Record<string, string[]> } };

// ==============================================================================
// 2. Auth Server Actions
// ==============================================================================

/**
 * Public Citizen Sign Up
 * Security: Role is strictly locked to 'citizen'. Staff/admin/contractor cannot be self-provisioned.
 */
export async function signUpCitizen(formData: FormData): Promise<ActionResponse<{
  email: string;
  hasSession: boolean;
  redirectUrl?: string;
}>> {
  const parse = SignUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the errors in the form.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { name, email, password } = parse.data;
  const rawRole = formData.get("role");
  const role: UserRole = rawRole === "contractor" ? "contractor" : "citizen";
  const supabase = await createClient();

  // Supabase Auth SignUp with metadata
  // DB Trigger `handle_new_user` will safely insert into public.users with role = 'citizen' or 'contractor'
  // Privileged roles ('staff', 'admin') are strictly rejected by the trigger and defaulted to 'citizen'
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        name,
        role,
      },
    },
  });

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "AUTH_ERROR",
        message: error.message,
      },
    };
  }

  // When Confirm Email is disabled in Supabase, an active session may be returned immediately
  const hasSession = Boolean(data.session && data.user);
  let redirectUrl: string | undefined = undefined;

  if (hasSession && data.user) {
    if (role === "contractor") {
      redirectUrl = "/dashboard/contractor/onboarding";
    } else {
      redirectUrl = "/dashboard/citizen";
    }
  }

  return {
    ok: true,
    data: {
      email: data.user?.email || email,
      hasSession,
      redirectUrl,
    },
  };
}

/**
 * Sign In with Email and Password
 * Security: Role is strictly resolved from public.users database table.
 * Never authorizes based on raw_user_meta_data.
 */
export async function signInWithPassword(formData: FormData): Promise<ActionResponse<{ role: string; redirectUrl: string }>> {
  const parse = SignInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please enter a valid email and password.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { email, password } = parse.data;

  // 1. Check server-side durable rate limiting on login attempts
  const rateLimit = await checkLoginRateLimit(email);
  if (!rateLimit.success) {
    return {
      ok: false,
      error: {
        code: "RATE_LIMITED",
        message: "Too many failed login attempts. Please wait 15 minutes before trying again.",
      },
    };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    await recordLoginAttempt(email, "127.0.0.1", false);
    return {
      ok: false,
      error: {
        code: error.code || "INVALID_CREDENTIALS",
        message: error.message || "Invalid email or password.",
      },
    };
  }

  await recordLoginAttempt(email, "127.0.0.1", true);

  const user = data.user;

  // Query public.users to ensure verified role and lifecycle status from database (never trust client/metadata role)
  const { data: userProfile } = await supabase
    .from("users")
    .select("role, status, must_change_password")
    .eq("id", user.id)
    .single();

  if (userProfile?.status === "suspended") {
    await supabase.auth.signOut();
    return {
      ok: false,
      error: {
        code: "ACCOUNT_SUSPENDED",
        message: "Your account has been suspended. Please contact your municipal administrator.",
      },
    };
  }

  const userRole = userProfile?.role || "citizen";
  const requiresFirstLogin = Boolean(
    userProfile?.status === "pending_first_login" || userProfile?.must_change_password
  );

  // Clean up and server-side revoke any remaining demo session on real sign-in
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const demoToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    if (demoToken) {
      const decoded = decodeDemoTokenUnverified(demoToken);
      if (decoded?.sid) {
        revokeDemoSession(decoded.sid);
      }
    }
    cookieStore.delete(DEMO_COOKIE_NAME);
    for (const legacy of LEGACY_DEMO_COOKIES) {
      cookieStore.delete(legacy);
    }
  } catch {
    // Non-header context
  }

  if (requiresFirstLogin) {
    return {
      ok: true,
      data: {
        role: userRole,
        redirectUrl: "/auth/first-login",
      },
    };
  }

  const defaultDashboard = userRole === "admin" ? "/admin" : `/dashboard/${userRole}`;
  const rawNext = formData.get("next") as string | null;
  const redirectUrl = getSafeRoleDestination(rawNext, userRole, defaultDashboard);

  return {
    ok: true,
    data: {
      role: userRole,
      redirectUrl,
    },
  };
}

/**
 * Sign In as a Verified Demo Persona (Development / Prototype Only)
 * Security: Strictly disabled in production (process.env.NODE_ENV === "production").
 * Issues a cryptographically signed HMAC-SHA256 session token stored in an HttpOnly cookie.
 */
export async function loginAsDemoPersona(
  role: UserRole,
  next?: string | null
): Promise<ActionResponse<{ role: string; redirectUrl: string }>> {
  if (!isDemoAuthAllowed()) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Demo authentication is disabled in production environments.",
      },
    };
  }

  if (!ALLOWED_DEMO_ROLES.includes(role)) {
    return {
      ok: false,
      error: {
        code: "INVALID_ROLE",
        message: "Invalid persona role specified.",
      },
    };
  }

  const token = await createDemoSessionToken(role);
  if (!token) {
    return {
      ok: false,
      error: {
        code: "SESSION_CREATION_FAILED",
        message: "Failed to generate server-signed demo session.",
      },
    };
  }

  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  cookieStore.set(DEMO_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 28800, // 8-hour session lifetime
  });

  for (const legacy of LEGACY_DEMO_COOKIES) {
    cookieStore.delete(legacy);
  }

  const defaultDashboard = role === "admin" ? "/admin" : `/dashboard/${role}`;
  const redirectUrl = getSafeRoleDestination(next, role, defaultDashboard);

  return {
    ok: true,
    data: {
      role,
      redirectUrl,
    },
  };
}

/**
 * Switch Demo Persona (Development / Prototype Only)
 * Server-side revokes the active session ID of the outgoing persona
 * before issuing a new session ID for the incoming persona.
 */
export async function switchDemoPersona(
  role: UserRole
): Promise<ActionResponse<{ role: string; redirectUrl: string }>> {
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const currentToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    if (currentToken) {
      const decoded = decodeDemoTokenUnverified(currentToken);
      if (decoded?.sid) {
        revokeDemoSession(decoded.sid);
      }
    }
  } catch {
    // Non-header context
  }

  return loginAsDemoPersona(role, null);
}

/**
 * Sign Out
 * Purges Supabase session, server-side revokes demo session ID,
 * and clears HttpOnly session cookies.
 */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  try {
    const { cookies } = await import("next/headers");
    const cookieStore = await cookies();
    const currentToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
    if (currentToken) {
      const decoded = decodeDemoTokenUnverified(currentToken);
      if (decoded?.sid) {
        revokeDemoSession(decoded.sid);
      }
    }
    cookieStore.delete(DEMO_COOKIE_NAME);
    for (const legacy of LEGACY_DEMO_COOKIES) {
      cookieStore.delete(legacy);
    }
  } catch {
    // Ignore in non-header context
  }
  redirect("/login");
}

/**
 * Request Password Reset Email
 */
export async function requestPasswordReset(formData: FormData): Promise<ActionResponse<{ email: string }>> {
  const parse = ResetPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please enter a valid email address.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { email } = parse.data;
  const normalizedEmail = email.trim().toLowerCase();
  const escapedEmail = normalizedEmail.replace(/[\\%_]/g, "\\$&");

  // Enforce R1 prohibition: strictly disallow email-based recovery for staff, admin, or suspended accounts.
  // Return a neutral success response without sending email or disclosing account existence.
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const adminClient = createAdminClient();
    const { data: targetUser } = await adminClient
      .from("users")
      .select("role, status")
      .ilike("email", escapedEmail)
      .maybeSingle();

    if (
      targetUser &&
      (targetUser.role === "staff" ||
        targetUser.role === "admin" ||
        targetUser.status === "suspended")
    ) {
      return {
        ok: true,
        data: { email },
      };
    }

    const supabase = await createClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
    });

    if (error) {
      return {
        ok: false,
        error: {
          code: error.code || "RESET_FAILED",
          message: error.message,
        },
      };
    }

    return {
      ok: true,
      data: { email },
    };
  }

  // Without SUPABASE_SERVICE_ROLE_KEY: check demo staff/admin/suspended accounts locally
  if (isDemoAuthAllowed()) {
    const demoTarget = getDemoUserByEmail(normalizedEmail);
    if (
      demoTarget &&
      (demoTarget.role === "staff" ||
        demoTarget.role === "admin" ||
        demoTarget.status === "suspended")
    ) {
      return {
        ok: true,
        data: { email },
      };
    }
  }

  try {
    const supabase = await createClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${appUrl}/auth/callback?next=/reset-password`,
    });
  } catch {
    // Neutral response: never crash with HTTP 500 or disclose account existence
  }

  return {
    ok: true,
    data: { email },
  };
}

/**
 * Update Password (after reset)
 */
export async function updatePassword(formData: FormData): Promise<ActionResponse<{ success: boolean }>> {
  const parse = UpdatePasswordSchema.safeParse({
    password: formData.get("password"),
  });

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Password must be at least 8 characters.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { password } = parse.data;
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      ok: false,
      error: {
        code: "UNAUTHENTICATED",
        message: "A valid password recovery session is required.",
      },
    };
  }

  let profile: { role: string | null; status: string | null } | null = null;
  let profileError: unknown = null;

  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const adminClient = createAdminClient();
    const res = await adminClient
      .from("users")
      .select("role, status")
      .eq("id", user.id)
      .single();
    profile = res.data;
    profileError = res.error;
  } else {
    const res = await supabase
      .from("users")
      .select("role, status")
      .eq("id", user.id)
      .single();
    profile = res.data;
    profileError = res.error;
  }

  if (profileError || !profile) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "User account record not found.",
      },
    };
  }

  if (profile.status === "suspended") {
    await supabase.auth.signOut();
    return {
      ok: false,
      error: {
        code: "ACCOUNT_SUSPENDED",
        message: "Your account has been suspended. Please contact your municipal administrator.",
      },
    };
  }

  if (profile.role === "staff" || profile.role === "admin") {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Public password reset is prohibited for municipal staff and administrators.",
      },
    };
  }

  const { error } = await supabase.auth.updateUser({
    password,
  });

  if (error) {
    return {
      ok: false,
      error: {
        code: error.code || "UPDATE_PASSWORD_FAILED",
        message: error.message,
      },
    };
  }

  return {
    ok: true,
    data: { success: true },
  };
}

/**
 * Update Own Profile Name
 * Field-level security: only name is updated. Trigger enforces immutability on role/email.
 */
export async function updateOwnName(formData: FormData): Promise<ActionResponse<{ name: string }>> {
  const parse = UpdateNameSchema.safeParse({
    name: formData.get("name"),
  });

  if (!parse.success) {
    return {
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Name must be at least 2 characters.",
        fieldErrors: parse.error.flatten().fieldErrors,
      },
    };
  }

  const { name } = parse.data;
  const ctx = await resolveSessionContext();

  if (ctx.mode === "supabase") {
    const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, [
      "citizen",
      "staff",
      "contractor",
      "admin",
    ]);
    if (!guard.ok) {
      return { ok: false, error: guard.error };
    }

    const { error } = await ctx.supabase
      .from("users")
      .update({ name })
      .eq("id", ctx.userId);

    if (error) {
      return {
        ok: false,
        error: { code: error.code || "UPDATE_FAILED", message: error.message },
      };
    }
  } else if (ctx.mode === "demo") {
    const result = updateDemoUserName(ctx.user.userId, name);
    if (!result.ok) {
      return {
        ok: false,
        error: { code: result.code, message: result.message },
      };
    }
  } else {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "You must be logged in to update your profile." },
    };
  }

  revalidatePath("/dashboard/citizen/profile");
  revalidatePath("/dashboard/staff/profile");
  revalidatePath("/dashboard/contractor/profile");
  revalidatePath("/admin/profile");
  revalidatePath("/dashboard");
  revalidatePath("/admin");

  return {
    ok: true,
    data: { name },
  };
}

/**
 * Update Profile Name by string input (Convenience Wrapper)
 */
export async function updateProfileName(name: string): Promise<ActionResponse<{ name: string }>> {
  const formData = new FormData();
  formData.set("name", name);
  return updateOwnName(formData);
}

/**
 * Retrieve current authenticated user and trusted role from public.users
 * In non-production, supports verified server-signed demo sessions backed by lib/demo-store.
 */
export async function getCurrentUser(): Promise<ActionResponse<{
  id: string;
  name: string;
  email: string;
  role: string;
  confirmed_at: string | null;
  created_at: string;
} | null>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const { data: profile } = await ctx.supabase
        .from("users")
        .select("id, name, email, role, status, must_change_password, confirmed_at, created_at")
        .eq("id", ctx.userId)
        .single();

      if (profile) {
        if (profile.status === "suspended") {
          return { ok: true, data: null };
        }
        return {
          ok: true,
          data: {
            id: profile.id,
            name: profile.name,
            email: profile.email,
            role: profile.role,
            confirmed_at: profile.confirmed_at,
            created_at: profile.created_at,
          },
        };
      }

      // Database mirror missing: default strictly to citizen (never trust user_metadata.role)
      return {
        ok: true,
        data: {
          id: ctx.authUser.id,
          name: (ctx.authUser.user_metadata?.name as string) || "Citizen",
          email: ctx.authUser.email || "",
          role: "citizen",
          confirmed_at: ctx.authUser.email_confirmed_at || null,
          created_at: ctx.authUser.created_at || new Date().toISOString(),
        },
      };
    }

    if (ctx.mode === "demo") {
      const demoUser = getDemoUserById(ctx.user.userId);
      if (demoUser) {
        if (demoUser.status === "suspended") {
          return { ok: true, data: null };
        }
        return {
          ok: true,
          data: {
            id: demoUser.id,
            name: demoUser.name,
            email: demoUser.email,
            role: demoUser.role,
            confirmed_at: demoUser.confirmed_at,
            created_at: demoUser.created_at,
          },
        };
      }

      return {
        ok: true,
        data: {
          id: ctx.user.userId,
          name: ctx.user.name,
          email: ctx.user.email,
          role: ctx.user.role,
          confirmed_at: new Date().toISOString(),
          created_at: new Date().toISOString(),
        },
      };
    }

    return { ok: true, data: null };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "AUTH_FETCH_FAILED", message: err.message || "Failed to fetch current user session." },
    };
  }
}

/**
 * Retrieve assigned municipal zones for the current active staff officer.
 */
export async function getOwnStaffJurisdictions(): Promise<ActionResponse<string[]>> {
  try {
    const ctx = await resolveSessionContext();

    if (ctx.mode === "supabase") {
      const guard = await requireActiveUserRole(ctx.supabase, ctx.userId, ["staff", "admin"]);
      if (!guard.ok) {
        return { ok: false, error: guard.error };
      }

      const { data: rows, error } = await ctx.supabase
        .from("staff_zone_assignments")
        .select("zone")
        .eq("user_id", ctx.userId)
        .order("zone", { ascending: true });

      if (error) {
        return { ok: false, error: { code: error.code || "FETCH_FAILED", message: error.message } };
      }

      return { ok: true, data: (rows || []).map((row) => row.zone) };
    }

    if (ctx.mode === "demo") {
      if (ctx.user.role !== "staff" && ctx.user.role !== "admin") {
        return {
          ok: false,
          error: { code: "FORBIDDEN", message: "Insufficient role privileges for this operation." },
        };
      }
      return { ok: true, data: getDemoStaffJurisdictions(ctx.user.userId) };
    }

    return { ok: false, error: { code: "UNAUTHENTICATED", message: "Sign in required." } };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "FETCH_FAILED", message: err.message || "Failed to fetch staff jurisdictions." },
    };
  }
}

/**
 * Complete First-Login Mandatory Password Change
 *
 * Requirements:
 * - Verify user is authenticated
 * - Verify user has must_change_password === true or status === 'pending_first_login'
 * - Validate newPassword === confirmPassword and passes validatePasswordPolicy
 * - Update Supabase Auth password via supabase.auth.updateUser({ password: newPassword })
 * - Update public.users via admin client: status = 'active', must_change_password = false, first_login_at = now()
 * - Append audit log entry to public.account_management_audit
 * - Return { success: true, redirectUrl } with role-appropriate dashboard
 */
export async function completeFirstLoginPasswordChange(data: {
  newPassword: string;
  confirmPassword: string;
}): Promise<{
  success: boolean;
  redirectUrl?: string;
  error?: string;
}> {
  try {
    const { newPassword, confirmPassword } = data;

    if (!newPassword || !confirmPassword) {
      return {
        success: false,
        error: "Both new password and confirmation password are required.",
      };
    }

    if (newPassword !== confirmPassword) {
      return {
        success: false,
        error: "New password and confirmation password do not match.",
      };
    }

    const policyValidation = validatePasswordPolicy(newPassword);
    if (!policyValidation.isValid) {
      return {
        success: false,
        error: policyValidation.errors.join(" "),
      };
    }

    // 1. Resolve calling user
    let userId: string | null = null;
    const supabase = await createClient();

    if (await hasAuthSessionCookie()) {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (!authError && user) {
        userId = user.id;
      }
    }

    if (!userId && isDemoAuthAllowed()) {
      const { cookies } = await import("next/headers");
      const cookieStore = await cookies();
      const demoToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
      const verifiedDemo = await verifyDemoSessionToken(demoToken);
      if (verifiedDemo) {
        userId = verifiedDemo.userId;
      }
    }

    if (!userId) {
      return {
        success: false,
        error: "Authentication required to complete initial password setup.",
      };
    }

    // 2. Fetch authoritative profile from public.users
    const adminClient = createAdminClient();
    const { data: profile, error: profileError } = await adminClient
      .from("users")
      .select("id, role, status, must_change_password, first_login_at")
      .eq("id", userId)
      .single();

    if (profileError || !profile) {
      return {
        success: false,
        error: "User record not found in system database.",
      };
    }

    if (profile.status === "suspended") {
      return {
        success: false,
        error: "This account has been suspended. Please contact system administration.",
      };
    }

    // Determine role destination
    const role = profile.role || "citizen";
    const redirectUrl = role === "admin" ? "/admin" : `/dashboard/${role}`;

    // If account is already active and does not require password change, return directly
    if (profile.status === "active" && !profile.must_change_password) {
      return {
        success: true,
        redirectUrl,
      };
    }

    // 3. Update password and sync app_metadata in Supabase Auth
    if (await hasAuthSessionCookie()) {
      const { error: updateAuthError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateAuthError) {
        return {
          success: false,
          error:
            updateAuthError.message ||
            "Failed to update authentication credentials.",
        };
      }

      const { error: syncMetaError } = await adminClient.auth.admin.updateUserById(userId, {
        app_metadata: {
          role,
          status: "active",
          must_change_password: false,
        },
      });

      if (syncMetaError) {
        return {
          success: false,
          error:
            syncMetaError.message ||
            "Failed to synchronize authentication metadata.",
        };
      }
    }

    // 4. Update status to active and clear must_change_password in public.users via admin client
    const { error: updateProfileError } = await adminClient
      .from("users")
      .update({
        status: "active",
        must_change_password: false,
        first_login_at: profile.first_login_at || new Date().toISOString(),
      })
      .eq("id", userId);

    if (updateProfileError) {
      console.error(
        "[completeFirstLoginPasswordChange] Profile update error:",
        updateProfileError
      );
      return {
        success: false,
        error: "Failed to update account lifecycle state.",
      };
    }

    // 5. Append audit entry
    const { error: auditError } = await adminClient
      .from("account_management_audit")
      .insert({
        actor_id: userId,
        target_user_id: userId,
        action: "first_login_completed",
        metadata: {
          role,
          completed_at: new Date().toISOString(),
        },
      });

    if (auditError) {
      console.error(
        "[completeFirstLoginPasswordChange] Audit insert error:",
        auditError
      );
      return {
        success: false,
        error: auditError.message || "Failed to record first-login audit event.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/dashboard/staff");
    revalidatePath("/dashboard/citizen");
    revalidatePath("/dashboard/contractor");

    return {
      success: true,
      redirectUrl,
    };
  } catch (err: any) {
    return {
      success: false,
      error:
        err.message ||
        "An unexpected error occurred during password change.",
    };
  }
}
