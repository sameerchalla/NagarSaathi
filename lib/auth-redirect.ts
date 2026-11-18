import { UserRole } from "@/types/domain";

/**
 * NagarSaathi — Hardened Authentication & Redirect Security Policy
 *
 * Implements strict, defense-in-depth redirect validation.
 * Authoritative boundaries: architecture.md §6 & OWASP ASVS 5.1.
 *
 * Mitigates:
 * 1. External open-redirects (e.g. https://evil.com, ftp://evil.com)
 * 2. Protocol-relative bypasses (e.g. //evil.com, ///evil.com)
 * 3. Backslash URL confusion (e.g. /\evil.com, \evil.com, /%5cevil.com)
 * 4. Directory traversal and encoded dot bypasses (/dashboard/citizen/../admin, /%2e%2e/)
 * 5. Double-encoding and control character injection (%25, %00, CRLF)
 * 6. Authentication redirect loop traps (/login, /register, /auth/callback)
 * 7. Privilege escalation & cross-role boundary violations (e.g. citizen -> /admin)
 */

const ROLE_DASHBOARDS: Record<UserRole, string> = {
  admin: "/admin",
  citizen: "/dashboard/citizen",
  staff: "/dashboard/staff",
  contractor: "/dashboard/contractor",
};

const ROLE_ALLOWED_PREFIXES: Record<UserRole, readonly string[]> = {
  admin: ["/admin"],
  citizen: ["/dashboard/citizen"],
  staff: ["/dashboard/staff"],
  contractor: ["/dashboard/contractor"],
};

const FORBIDDEN_REDIRECT_PREFIXES = [
  "/login",
  "/register",
  "/auth",
  "/verify",
  "/forgot-password",
  "/reset-password",
  "/thank-you",
  "/api",
] as const;

export function getSafeRoleDestination(
  next: string | null | undefined,
  role: string,
  fallbackDashboard?: string
): string {
  const validRole = (["citizen", "staff", "contractor", "admin"].includes(role)
    ? role
    : "citizen") as UserRole;

  const defaultDestination = fallbackDashboard || ROLE_DASHBOARDS[validRole];

  if (!next || typeof next !== "string") {
    return defaultDestination;
  }

  const trimmed = next.trim();

  // 1. Structural check: Must start with a single "/"
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return defaultDestination;
  }

  // 2. Reject control characters (0x00-0x1F, 0x7F) and CRLF injection
  if (/[\x00-\x1F\x7F]/.test(trimmed) || trimmed.includes("\r") || trimmed.includes("\n")) {
    return defaultDestination;
  }

  // 3. Reject backslashes in raw or encoded formats (causes URL parser confusion in WebKit/Chromium)
  if (
    trimmed.includes("\\") ||
    /%5c/i.test(trimmed) ||
    /%255c/i.test(trimmed)
  ) {
    return defaultDestination;
  }

  // 4. Reject double-encoding and null-byte bypasses
  if (/%25/i.test(trimmed) || /%00/i.test(trimmed)) {
    return defaultDestination;
  }

  // 5. Scheme & userinfo injection check before query string
  const pathPartBeforeQuery = trimmed.split("?")[0].split("#")[0];
  if (pathPartBeforeQuery.includes(":") || pathPartBeforeQuery.includes("@")) {
    return defaultDestination;
  }

  // 6. Reject raw directory traversal attempts
  if (
    pathPartBeforeQuery.includes("/../") ||
    pathPartBeforeQuery.endsWith("/..") ||
    /%2e%2e/i.test(pathPartBeforeQuery)
  ) {
    return defaultDestination;
  }

  // 7. Parse with standard URL parser using fixed trusted origin
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed, "http://localhost");
  } catch {
    return defaultDestination;
  }

  const pathname = parsedUrl.pathname;

  // 8. Prevent redirect loops to auth routes
  for (const forbidden of FORBIDDEN_REDIRECT_PREFIXES) {
    if (pathname === forbidden || pathname.startsWith(`${forbidden}/`)) {
      return defaultDestination;
    }
  }

  // 9. Strict role-based destination policy
  const allowedPrefixes = ROLE_ALLOWED_PREFIXES[validRole] || [];
  const isAuthorizedPath = allowedPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isAuthorizedPath) {
    return defaultDestination;
  }

  // 10. Sanitize and preserve query string safely
  let safeSearch = "";
  if (parsedUrl.search) {
    try {
      const searchParams = new URLSearchParams(parsedUrl.search);
      // Remove any nested open-redirect vectors that might be forwarded
      searchParams.delete("next");
      searchParams.delete("redirect");
      searchParams.delete("callbackUrl");
      searchParams.delete("returnTo");

      const reconstructed = searchParams.toString();
      if (reconstructed) {
        safeSearch = `?${reconstructed}`;
      }
    } catch {
      safeSearch = "";
    }
  }

  return `${pathname}${safeSearch}`;
}
