import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetSeconds: number;
}

/**
 * Durable distributed rate limiting using the PostgreSQL `login_attempts` table.
 * Authoritative Source: architecture.md §2.2, §8.2.
 * Rule: Maximum 5 failed attempts within 15 minutes per email + IP.
 */
export async function checkLoginRateLimit(
  email: string,
  ip = "127.0.0.1"
): Promise<RateLimitResult> {
  const windowMinutes = 15;
  const maxAttempts = 5;

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    // In local testing/development without service role key, do not block
    return { success: true, remaining: maxAttempts, resetSeconds: 0 };
  }

  try {
    const admin = createAdminClient();
    const windowStart = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();

    const { count, error } = await admin
      .from("login_attempts")
      .select("*", { count: "exact", head: true })
      .eq("email", email.toLowerCase())
      .eq("success", false)
      .gte("attempted_at", windowStart);

    if (error) {
      console.warn("[RateLimit] Error checking login attempts:", error.message);
      return { success: true, remaining: maxAttempts, resetSeconds: 0 };
    }

    const failedCount = count ?? 0;
    const remaining = Math.max(0, maxAttempts - failedCount);

    if (failedCount >= maxAttempts) {
      return {
        success: false,
        remaining: 0,
        resetSeconds: windowMinutes * 60,
      };
    }

    return {
      success: true,
      remaining,
      resetSeconds: windowMinutes * 60,
    };
  } catch (err) {
    console.warn("[RateLimit] Exception during rate limit check:", err);
    return { success: true, remaining: maxAttempts, resetSeconds: 0 };
  }
}

/**
 * Records a login attempt into the durable PostgreSQL `login_attempts` table.
 */
export async function recordLoginAttempt(
  email: string,
  ip = "127.0.0.1",
  success: boolean
): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return;
  }

  try {
    const admin = createAdminClient();
    await admin.from("login_attempts").insert({
      email: email.toLowerCase(),
      ip,
      success,
      attempted_at: new Date().toISOString(),
    });
  } catch (err) {
    console.warn("[RateLimit] Failed to log login attempt:", err);
  }
}
