import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseUrl, getSupabaseAnonKey } from "./config";
import type { Database } from "@/types/database";

/**
 * Creates a Supabase client for Server Components, Server Actions,
 * and Route Handlers in Next.js 15 App Router.
 * Strongly typed with NagarSaathi Database schema definitions.
 *
 * In Next.js 15, `cookies()` returns a Promise and must be awaited.
 */
export async function hasAuthSessionCookie(): Promise<boolean> {
  const cookieStore = await cookies();
  return cookieStore.getAll().some(
    (c) => c.name.startsWith("sb-") && c.name.includes("-auth-token")
  );
}

export async function createClient<T = Database>() {
  const cookieStore = await cookies();
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  return createServerClient<T>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be safely ignored when middleware handles session refresh.
        }
      },
    },
  });
}
