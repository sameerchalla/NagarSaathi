import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Validates that a redirect path is internal and safe against open-redirect attacks.
 * Disallows:
 * - Protocol-relative URLs (e.g. //evil.com)
 * - URLs with explicit schemes (e.g. https://evil.com, javascript:...)
 * - Backslashes (e.g. /\evil.com)
 * - Relative directory traversal
 */
function getSafeRedirectUrl(next: string | null, origin: string, fallbackPath: string): string {
  if (!next || typeof next !== "string") {
    return `${origin}${fallbackPath}`;
  }

  const trimmed = next.trim();

  // Must start with exactly one forward slash, followed by an alphanumeric character or valid path separator
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes(":") || trimmed.includes("@")) {
    return `${origin}${fallbackPath}`;
  }

  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.origin !== origin) {
      return `${origin}${fallbackPath}`;
    }
    return `${origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return `${origin}${fallbackPath}`;
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const rawNext = searchParams.get("next");

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_auth_code`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    console.error("[Auth Callback] PKCE code exchange failed:", error?.message);
    return NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
  }

  const user = data.user;

  // Retrieve role and lifecycle state strictly from authoritative database table public.users
  // NEVER trust client-provided user_metadata to avoid privilege escalation spoofing
  const { data: userProfile, error: profileError } = await supabase
    .from("users")
    .select("role, status, must_change_password, confirmed_at")
    .eq("id", user.id)
    .single();

  if (profileError || !userProfile) {
    console.warn("[Auth Callback] Missing public.users profile for user:", user.id);
    // Safe default to citizen dashboard if profile row is delayed
    const safeTarget = getSafeRedirectUrl(rawNext, origin, "/dashboard/citizen");
    return NextResponse.redirect(safeTarget);
  }

  if (userProfile.status === "suspended") {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?error=account_suspended`);
  }

  if (userProfile.must_change_password || userProfile.status === "pending_first_login") {
    return NextResponse.redirect(`${origin}/auth/first-login`);
  }

  const role = userProfile.role;
  let targetDashboard = role === "admin" ? "/admin" : `/dashboard/${role}`;

  // For contractor persona, verify onboarding and credential verification status
  if (role === "contractor") {
    const { data: contractorProfile } = await supabase
      .from("contractor_profiles")
      .select("status")
      .eq("id", user.id)
      .maybeSingle();

    if (!contractorProfile || contractorProfile.status === "pending" || contractorProfile.status === "rejected") {
      targetDashboard = "/dashboard/contractor/onboarding";
    }
  }

  // Strictly block staff/admin accounts from landing on public /reset-password
  if ((role === "staff" || role === "admin") && rawNext?.trim().startsWith("/reset-password")) {
    return NextResponse.redirect(`${origin}${targetDashboard}`);
  }

  const safeRedirect = getSafeRedirectUrl(rawNext, origin, targetDashboard);
  return NextResponse.redirect(safeRedirect);
}
