/**
 * NagarSaathi — Supabase Environment & Client Configuration
 *
 * Safely resolves and validates Supabase environment variables without
 * printing or leaking sensitive credentials.
 */

export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!url) {
    throw new Error(
      "[Supabase Config Error] NEXT_PUBLIC_SUPABASE_URL is not set. Please define it in your .env.local file."
    );
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Invalid protocol");
    }
  } catch {
    throw new Error(
      "[Supabase Config Error] NEXT_PUBLIC_SUPABASE_URL is invalid. It must be a valid HTTP or HTTPS URL."
    );
  }

  return url;
}

export function getSupabaseAnonKey(): string {
  // Support both the current Supabase publishable key convention and classic anon key
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!key) {
    throw new Error(
      "[Supabase Config Error] Supabase public key is missing. Please define NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY in your .env.local file."
    );
  }

  return key;
}

export function getSupabaseServiceRoleKey(): string {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    throw new Error(
      "[Supabase Config Error] SUPABASE_SERVICE_ROLE_KEY is not set. This server-only key is required for administrative tasks."
    );
  }

  return serviceRoleKey;
}

/**
 * Checks if client-side Supabase configuration is present without throwing.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  return Boolean(url && key);
}

/**
 * Validates configuration availability without printing sensitive values.
 */
export function validateSupabaseConfig(): {
  hasUrl: boolean;
  hasPublishableKey: boolean;
  hasAnonKey: boolean;
  hasServiceRoleKey: boolean;
  isReady: boolean;
} {
  const hasUrl = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const hasPublishableKey = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
  const hasAnonKey = Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const hasServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return {
    hasUrl,
    hasPublishableKey,
    hasAnonKey,
    hasServiceRoleKey,
    isReady: hasUrl && (hasPublishableKey || hasAnonKey),
  };
}
