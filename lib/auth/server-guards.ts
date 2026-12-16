import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { AccountStatus, UserRole } from "@/types/domain";

export type ActiveUserGuardResult =
  | {
      ok: true;
      profile: {
        role: UserRole;
        status: AccountStatus;
        must_change_password: boolean;
      };
    }
  | {
      ok: false;
      error: {
        code: "FORBIDDEN" | "ACCOUNT_SUSPENDED" | "FIRST_LOGIN_REQUIRED";
        message: string;
      };
    };

/**
 * Verifies in `public.users` that the authenticated user:
 * 1. Exists in `public.users`
 * 2. Is not suspended (`status === "suspended"` -> ACCOUNT_SUSPENDED)
 * 3. Has completed first-login password change (`status === "active" && !must_change_password`)
 * 4. Holds one of the allowed application roles
 */
export async function requireActiveUserRole(
  supabase: SupabaseClient<Database>,
  userId: string,
  allowedRoles: UserRole[]
): Promise<ActiveUserGuardResult> {
  const { data: profile, error } = await supabase
    .from("users")
    .select("role, status, must_change_password")
    .eq("id", userId)
    .single();

  if (error || !profile) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "User account record not found.",
      },
    };
  }

  if (profile.status === "suspended") {
    return {
      ok: false,
      error: {
        code: "ACCOUNT_SUSPENDED",
        message:
          "Your account has been suspended. Please contact your municipal administrator.",
      },
    };
  }

  if (profile.status !== "active" || profile.must_change_password) {
    return {
      ok: false,
      error: {
        code: "FIRST_LOGIN_REQUIRED",
        message:
          "You must complete your first-login password change before accessing this resource.",
      },
    };
  }

  if (!allowedRoles.includes(profile.role as UserRole)) {
    return {
      ok: false,
      error: {
        code: "FORBIDDEN",
        message: "Insufficient role privileges for this operation.",
      },
    };
  }

  return {
    ok: true,
    profile: {
      role: profile.role as UserRole,
      status: profile.status as AccountStatus,
      must_change_password: Boolean(profile.must_change_password),
    },
  };
}
