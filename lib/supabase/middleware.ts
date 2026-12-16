import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseUrl, getSupabaseAnonKey, isSupabaseConfigured } from "./config";
import { getSafeRoleDestination } from "@/lib/auth-redirect";
import {
  DEMO_COOKIE_NAME,
  LEGACY_DEMO_COOKIES,
  isDemoAuthAllowed,
  verifyDemoSessionToken,
} from "@/lib/demo-session";
import { getDemoUserById } from "@/lib/demo-store";

/**
 * NagarSaathi — Next.js 15 Session Refresh & Role Route Protection Middleware
 * Authoritative Blueprint: architecture.md §6 & OWASP ASVS 4.0
 *
 * Rules:
 * 1. Refresh Supabase session tokens on non-static routes via @supabase/ssr.
 * 2. In production, authorization relies strictly on Supabase Auth & public.users role table.
 * 3. Never authorize based on user_metadata.role or unsigned client-controlled cookies.
 * 4. In non-production, allow only server-signed, HMAC-verified demo session tokens with strict role boundaries.
 * 5. Enforce role-scoped URL prefix boundaries:
 *    citizen    -> /dashboard/citizen
 *    staff      -> /dashboard/staff
 *    contractor -> /dashboard/contractor
 *    admin      -> /admin
 *    Unauthorized role access redirects to the user's own dashboard (no 403 information leak).
 * 6. Authenticated users visiting /login or /register are redirected home-by-role.
 * 7. Unauthenticated users visiting protected routes redirect to /login with safe return path preserved.
 */
export async function updateSession(request: NextRequest) {
  // 0. Bypass internal demo session verification API route to prevent middleware interception
  if (request.nextUrl.pathname.startsWith("/api/auth/demo-session")) {
    return NextResponse.next();
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  // Clean up any legacy unsigned client cookies from prior versions
  for (const legacyCookie of LEGACY_DEMO_COOKIES) {
    if (request.cookies.has(legacyCookie)) {
      supabaseResponse.cookies.delete(legacyCookie);
    }
  }

  if (!isSupabaseConfigured()) {
    return supabaseResponse;
  }

  try {
    const supabaseUrl = getSupabaseUrl();
    const supabaseAnonKey = getSupabaseAnonKey();

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    });

    const pathname = request.nextUrl.pathname;
    const isAuthRoute = pathname.startsWith("/login") || pathname.startsWith("/register");
    const isProtectedRoute = pathname.startsWith("/dashboard") || pathname.startsWith("/admin");
    const isFirstLoginRoute = pathname === "/auth/first-login" || pathname === "/first-login";
    const isSignoutRoute = pathname.startsWith("/auth/signout") || pathname.startsWith("/api/auth");

    // 1. Check for authentic Supabase Auth Session
    const hasAuthCookie = request.cookies.getAll().some(
      (c) => c.name.startsWith("sb-") && c.name.includes("-auth-token")
    );

    let user = null;
    if (hasAuthCookie) {
      const { data } = await supabase.auth.getUser();
      user = data.user;
    }

    if (user) {
      // Resolve verified role, status, and first-login requirements strictly from public.users
      let userRole = "citizen";
      let userStatus = "active";
      let mustChangePassword = false;

      const { data: profile } = await supabase
        .from("users")
        .select("role, status, must_change_password")
        .eq("id", user.id)
        .single();

      if (profile) {
        if (profile.role) userRole = profile.role;
        if (profile.status) userStatus = profile.status;
        mustChangePassword = Boolean(
          profile.must_change_password || profile.status === "pending_first_login"
        );
      }

      // A. Account Suspension Check (Fail Closed Immediately)
      if (userStatus === "suspended") {
        await supabase.auth.signOut();
        const redirectUrl = new URL("/login", request.url);
        redirectUrl.searchParams.set("error", "account_suspended");
        const suspendedResponse = NextResponse.redirect(redirectUrl);
        // Clear all session tokens
        request.cookies.getAll().forEach((c) => {
          if (c.name.startsWith("sb-") && c.name.includes("-auth-token")) {
            suspendedResponse.cookies.delete(c.name);
          }
        });
        return suspendedResponse;
      }

      // B. Mandatory First-Login Password Change Enforcement
      if (mustChangePassword) {
        if (!isFirstLoginRoute && !isSignoutRoute) {
          return NextResponse.redirect(new URL("/auth/first-login", request.url));
        }
        return supabaseResponse;
      }

      const ownDashboard = userRole === "admin" ? "/admin" : `/dashboard/${userRole}`;

      // C. Active User Visiting First-Login Page (Redirect to Own Dashboard)
      if (isFirstLoginRoute && userStatus === "active" && !mustChangePassword) {
        return NextResponse.redirect(new URL(ownDashboard, request.url));
      }

      // D. Redirect authenticated user away from public login/register
      if (isAuthRoute) {
        const rawNext = request.nextUrl.searchParams.get("next");
        const safeDestination = getSafeRoleDestination(rawNext, userRole, ownDashboard);
        return NextResponse.redirect(new URL(safeDestination, request.url));
      }

      // E. Enforce strict role-scoped prefix boundaries
      if (pathname.startsWith("/admin") && userRole !== "admin") {
        return NextResponse.redirect(new URL(ownDashboard, request.url));
      }
      if (pathname.startsWith("/dashboard/citizen") && userRole !== "citizen") {
        return NextResponse.redirect(new URL(ownDashboard, request.url));
      }
      if (pathname.startsWith("/dashboard/staff") && userRole !== "staff") {
        return NextResponse.redirect(new URL(ownDashboard, request.url));
      }
      if (pathname.startsWith("/dashboard/contractor") && userRole !== "contractor") {
        return NextResponse.redirect(new URL(ownDashboard, request.url));
      }

      return supabaseResponse;
    }

    // 2. Non-Production Demo Session Validation (Cryptographically signed, server-issued)
    if (isDemoAuthAllowed()) {
      const demoToken = request.cookies.get(DEMO_COOKIE_NAME)?.value;
      const verifiedDemoSession = await verifyDemoSessionToken(demoToken);

      if (verifiedDemoSession) {
        const demoRole = verifiedDemoSession.role;
        const ownDashboard = demoRole === "admin" ? "/admin" : `/dashboard/${demoRole}`;

        // Check demo store user status locally without external Supabase network query
        let demoStatus = "active";
        let demoMustChangePassword = false;

        const demoProfile = getDemoUserById(verifiedDemoSession.userId);
        if (demoProfile) {
          if (demoProfile.status) demoStatus = demoProfile.status;
          demoMustChangePassword = Boolean(
            demoProfile.must_change_password || demoProfile.status === "pending_first_login"
          );
        }

        // A. Demo Account Suspension Check
        if (demoStatus === "suspended") {
          const redirectUrl = new URL("/login", request.url);
          redirectUrl.searchParams.set("error", "account_suspended");
          const suspendedResponse = NextResponse.redirect(redirectUrl);
          suspendedResponse.cookies.delete(DEMO_COOKIE_NAME);
          return suspendedResponse;
        }

        // B. Demo Mandatory First-Login Password Change
        if (demoMustChangePassword) {
          if (!isFirstLoginRoute && !isSignoutRoute) {
            return NextResponse.redirect(new URL("/auth/first-login", request.url));
          }
          return supabaseResponse;
        }

        // C. Active Demo Visiting First-Login Page
        if (isFirstLoginRoute && demoStatus === "active" && !demoMustChangePassword) {
          return NextResponse.redirect(new URL(ownDashboard, request.url));
        }

        // Authenticated demo persona visiting /login or /register
        if (isAuthRoute) {
          const rawNext = request.nextUrl.searchParams.get("next");
          const safeDestination = getSafeRoleDestination(rawNext, demoRole, ownDashboard);
          return NextResponse.redirect(new URL(safeDestination, request.url));
        }

        // Strict role-scoped prefix boundaries for demo sessions as well
        if (pathname.startsWith("/admin") && demoRole !== "admin") {
          return NextResponse.redirect(new URL(ownDashboard, request.url));
        }
        if (pathname.startsWith("/dashboard/citizen") && demoRole !== "citizen") {
          return NextResponse.redirect(new URL(ownDashboard, request.url));
        }
        if (pathname.startsWith("/dashboard/staff") && demoRole !== "staff") {
          return NextResponse.redirect(new URL(ownDashboard, request.url));
        }
        if (pathname.startsWith("/dashboard/contractor") && demoRole !== "contractor") {
          return NextResponse.redirect(new URL(ownDashboard, request.url));
        }

        return supabaseResponse;
      } else if (demoToken) {
        // Token exists but is invalid, expired, tampered, or revoked — invalidate it immediately
        supabaseResponse.cookies.delete(DEMO_COOKIE_NAME);
      }
    }

    // 3. Unauthenticated Visitor Handling
    if (isProtectedRoute || isFirstLoginRoute) {
      const redirectUrl = new URL("/login", request.url);
      const returnTarget = `${request.nextUrl.pathname}${request.nextUrl.search}`;
      redirectUrl.searchParams.set("next", returnTarget);
      const redirectResponse = NextResponse.redirect(redirectUrl);
      if (request.cookies.has(DEMO_COOKIE_NAME)) {
        redirectResponse.cookies.delete(DEMO_COOKIE_NAME);
      }
      return redirectResponse;
    }
  } catch (error) {
    console.warn(
      "[Supabase Middleware] Session check warning:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }

  return supabaseResponse;
}
