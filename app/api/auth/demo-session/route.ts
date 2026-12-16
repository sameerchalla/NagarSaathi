import { NextRequest, NextResponse } from "next/server";
import {
  isDemoAuthAllowed,
  isDemoSessionActiveLocally,
  registerDemoSession,
  revokeDemoSession,
  clearAllDemoSessions,
  getActiveSessionMap,
  ALLOWED_DEMO_ROLES,
  UserRole,
} from "@/lib/demo-session";
import { resetDemoStore } from "@/lib/demo-store";

/**
 * Internal Demo Session Verification & Revocation Registry API Route
 *
 * GET: Queries session status by sid. Returns { active: boolean, role?: string, exp?: number }.
 * POST: Programmatic session registration/revocation for server operations and tests.
 */
export async function GET(request: NextRequest) {
  if (!isDemoAuthAllowed()) {
    return NextResponse.json(
      { active: false, reason: "Demo auth disabled in this environment" },
      { status: 403 }
    );
  }

  const sid = request.nextUrl.searchParams.get("sid");
  if (!sid) {
    return NextResponse.json(
      { active: false, reason: "Missing session ID" },
      { status: 400 }
    );
  }

  const isActive = isDemoSessionActiveLocally(sid);
  if (!isActive) {
    return NextResponse.json({
      active: false,
      reason: "Session revoked, expired, or not found",
    });
  }

  const session = getActiveSessionMap().get(sid);
  return NextResponse.json({
    active: true,
    role: session?.role,
    exp: session?.exp,
  });
}

export async function POST(request: NextRequest) {
  if (!isDemoAuthAllowed()) {
    return NextResponse.json(
      { ok: false, error: "Demo auth disabled in this environment" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { action, sid, role, exp } = body;

    if (action === "revokeAll") {
      clearAllDemoSessions();
      return NextResponse.json({ ok: true, action: "all_revoked" });
    }

    if (action === "resetDemoStore") {
      resetDemoStore();
      return NextResponse.json({ ok: true, action: "demo_store_reset" });
    }

    if (!sid || typeof sid !== "string") {
      return NextResponse.json(
        { ok: false, error: "Invalid session ID" },
        { status: 400 }
      );
    }

    if (action === "register") {
      if (!role || !exp || !ALLOWED_DEMO_ROLES.includes(role as UserRole)) {
        return NextResponse.json(
          { ok: false, error: "Missing or invalid role or exp" },
          { status: 400 }
        );
      }
      registerDemoSession(sid, role as UserRole, Number(exp));
      return NextResponse.json({ ok: true, action: "registered", sid });
    }

    if (action === "revoke") {
      revokeDemoSession(sid);
      return NextResponse.json({ ok: true, action: "revoked", sid });
    }

    return NextResponse.json(
      { ok: false, error: "Unknown action" },
      { status: 400 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err.message || "Failed to process request" },
      { status: 500 }
    );
  }
}
