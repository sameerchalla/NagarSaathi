import "server-only";

import type { SupabaseClient, User as SupabaseAuthUser } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { createClient, hasAuthSessionCookie } from "@/lib/supabase/server";
import {
  DEMO_COOKIE_NAME,
  isDemoAuthAllowed,
  verifyDemoSessionToken,
  type DemoSessionPayload,
} from "@/lib/demo-session";
import { getDemoUserById } from "@/lib/demo-store";

export type SessionContext =
  | {
      mode: "supabase";
      userId: string;
      authUser: SupabaseAuthUser;
      supabase: SupabaseClient<Database>;
    }
  | {
      mode: "demo";
      user: DemoSessionPayload;
    }
  | {
      mode: "unauthenticated";
    };

/**
 * Authoritative Session Context Resolver
 *
 * Precedence:
 * 1. Real Supabase Auth session (`sb-*-auth-token` cookie + `supabase.auth.getUser()`):
 *    Strictly returns `mode: "supabase"` and NEVER falls back to demo data.
 * 2. Non-production verified HMAC-SHA256 demo session (`nagarsaathi_demo_session` cookie):
 *    Only evaluated when `isDemoAuthAllowed()` is true.
 * 3. Otherwise returns `mode: "unauthenticated"`.
 */
export async function resolveSessionContext(): Promise<SessionContext> {
  if (await hasAuthSessionCookie()) {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (!error && user) {
      return {
        mode: "supabase",
        userId: user.id,
        authUser: user,
        supabase,
      };
    }
  }

  if (isDemoAuthAllowed()) {
    try {
      const { cookies } = await import("next/headers");
      const cookieStore = await cookies();
      const demoToken = cookieStore.get(DEMO_COOKIE_NAME)?.value;
      const verifiedDemo = await verifyDemoSessionToken(demoToken);

      if (verifiedDemo) {
        const demoUser = getDemoUserById(verifiedDemo.userId);
        if (demoUser && demoUser.status === "suspended") {
          return { mode: "unauthenticated" };
        }
        return {
          mode: "demo",
          user: verifiedDemo,
        };
      }
    } catch {
      // Non-header context
    }
  }

  return { mode: "unauthenticated" };
}
