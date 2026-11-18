import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseUrl, getSupabaseAnonKey } from "./config";
import type { Database } from "@/types/database";

/**
 * Creates a Supabase client for use in Client Components ("use client").
 * Uses @supabase/ssr to manage auth tokens in cookies.
 * Strongly typed with NagarSaathi Database schema definitions.
 */
export function createClient<T = Database>() {
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();

  return createBrowserClient<T>(supabaseUrl, supabaseAnonKey);
}
