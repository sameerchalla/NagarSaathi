"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import { checkLoginRateLimit, recordLoginAttempt } from "@/lib/rate-limit";
import { getSafeRoleDestination } from "@/lib/auth-redirect";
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

  // Query public.users to ensure verified role from database (never trust client/metadata role)
  const { data: userProfile } = await supabase
    .from("users")
    .select("role")
    .eq("id", user.id)
    .single();

  const userRole = userProfile?.role || "citizen";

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
  const supabase = await createClient();
  let userId: string | null = null;
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (!authError && user) {
    userId = user.id;
  } else if (isDemoAuthAllowed()) {
    const current = await getCurrentUser();
    if (current.ok && current.data) {
      userId = current.data.id;
    }
  }

  if (!userId) {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "You must be logged in to update your profile." },
    };
  }

  const { error } = await supabase
    .from("users")
    .update({ name })
    .eq("id", userId);

  if (error) {
    return {
      ok: false,
      error: { code: error.code || "UPDATE_FAILED", message: error.message },
    };
  }

  revalidatePath("/dashboard/citizen/profile");
  revalidatePath("/dashboard/staff/profile");
  revalidatePath("/dashboard/contractor/profile");
  revalidatePath("/admin/profile");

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
 * In non-production, supports verified server-signed demo sessions.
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
    if (await hasAuthSessionCookie()) {
      const supabase = await createClient();
      const { data: { user }, error } = await supabase.auth.getUser();

      if (!error && user) {
        const { data: profile } = await supabase
          .from("users")
          .select("id, name, email, role, confirmed_at, created_at")
          .eq("id", user.id)
          .single();

        if (profile) {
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
            id: user.id,
            name: (user.user_metadata?.name as string) || "Citizen",
            email: user.email || "",
            role: "citizen",
            confirmed_at: user.email_confirmed_at || null,
            created_at: user.created_at || new Date().toISOString(),
          },
        };
      }
    }

    // Check non-production server-signed demo session
    if (isDemoAuthAllowed()) {
      const { cookies } = await import("next/headers");
      const cookieStore = await cookies();
      const demoToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
      const verifiedDemo = await verifyDemoSessionToken(demoToken);

      if (verifiedDemo) {
        return {
          ok: true,
          data: {
            id: verifiedDemo.userId,
            name: verifiedDemo.name,
            email: verifiedDemo.email,
            role: verifiedDemo.role,
            confirmed_at: new Date().toISOString(),
            created_at: new Date().toISOString(),
          },
        };
      }
    }

    return { ok: true, data: null };
  } catch (err: any) {
    return {
      ok: false,
      error: { code: "AUTH_FETCH_FAILED", message: err.message || "Failed to fetch current user session." },
    };
  }
}
