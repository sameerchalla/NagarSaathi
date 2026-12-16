import { BrowserContext } from "@playwright/test";
import { UserRole } from "../../types/domain";
import {
  createDemoSessionToken,
  decodeDemoTokenUnverified,
  DEMO_COOKIE_NAME,
} from "../../lib/demo-session";

// Ensure test runner environment is initialized with test-mode demo permissions
if (!process.env.APP_ENV) {
  process.env.APP_ENV = "test";
}
if (!process.env.ENABLE_DEMO_AUTH) {
  process.env.ENABLE_DEMO_AUTH = "true";
}
if (!process.env.DEMO_SESSION_SECRET) {
  process.env.DEMO_SESSION_SECRET = "nagarsaathi_local_secure_demo_hmac_sha256_key_at_least_32_chars";
}

/**
 * Playwright Test Helper: Sets a valid server-signed demo session cookie
 * and registers the session ID with the live server.
 */
export async function authenticateAsDemoPersona(
  context: BrowserContext,
  role: UserRole = "citizen",
  baseUrl: string = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000"
): Promise<void> {
  const token = await createDemoSessionToken(role);
  if (token) {
    const decoded = decodeDemoTokenUnverified(token);
    if (decoded?.sid) {
      try {
        await fetch(`${baseUrl}/api/auth/demo-session`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "register",
            sid: decoded.sid,
            role: decoded.role,
            exp: decoded.exp,
          }),
        });
      } catch {
        // Fallback if test running in isolated environment
      }
    }

    await context.addCookies([
      {
        name: DEMO_COOKIE_NAME,
        value: token,
        url: baseUrl,
      },
    ]);
  }
}

/**
 * Playwright Test Helper: Resets the server-side demo store to its initial seeded state.
 */
export async function resetDemoStore(
  baseUrl: string = process.env.PLAYWRIGHT_BASE_URL || "http://localhost:3000"
): Promise<void> {
  const res = await fetch(`${baseUrl}/api/auth/demo-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "resetDemoStore" }),
  });
  if (!res.ok) {
    throw new Error(`Failed to reset demo store: HTTP ${res.status}`);
  }
}
