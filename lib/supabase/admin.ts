import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseUrl, getSupabaseServiceRoleKey } from "./config";
import type { Database } from "@/types/database";

/**
 * Creates a Supabase admin client using the service-role key.
 * Strongly typed with NagarSaathi Database schema definitions.
 *
 * CAUTION: Bypasses Row-Level Security (RLS). Confined exclusively to
 * server-side administrative tasks and protected server actions.
 * Guarded with `import "server-only"` to prevent bundling into client builds.
 */
export function createAdminClient<T = Database>() {
  const supabaseUrl = getSupabaseUrl();
  const serviceRoleKey = getSupabaseServiceRoleKey();

  return createClient<T>(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
