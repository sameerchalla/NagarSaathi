import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";
import { DEMO_COOKIE_NAME } from "../../lib/demo-session";

test.describe("07: Role-Based Security & Authorization Boundaries", () => {
  test("Scenario 1: Unauthenticated access to all role portals is denied and redirected to /login", async ({ page, context }) => {
    await context.clearCookies();

    const protectedRoutes = [
      "/dashboard/citizen",
      "/dashboard/citizen/grievances",
      "/dashboard/citizen/grievances/new",
      "/dashboard/staff",
      "/dashboard/staff/queue",
      "/dashboard/contractor",
      "/dashboard/contractor/opportunities",
      "/dashboard/contractor/work-orders",
      "/admin",
      "/admin/contractors",
      "/admin/users",
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
      expect(page.url()).toContain("next=");
    }
  });

  test("Scenario 2: Forged client cookies (nagarsaathi_demo_mode / nagarsaathi_demo_role) are rejected and redirected to /login", async ({ page, context }) => {
    await context.clearCookies();

    // Attacker attempts to forge legacy client-side cookies
    await context.addCookies([
      {
        name: "nagarsaathi_demo_mode",
        value: "true",
        domain: "localhost",
        path: "/",
      },
      {
        name: "nagarsaathi_demo_role",
        value: "admin",
        domain: "localhost",
        path: "/",
      },
    ]);

    // Direct access to /admin must be rejected
    await page.goto("/admin");
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    expect(page.url()).toContain("/login?next=%2Fadmin");
  });

  test("Scenario 3: Tampered server-session token is rejected and redirected to /login", async ({ page, context }) => {
    await context.clearCookies();

    // Attacker crafts a bogus token with a forged role payload and invalid signature
    const forgedPayload = Buffer.from(
      JSON.stringify({
        role: "admin",
        name: "Attacker",
        email: "attacker@evil.com",
        userId: "00000000-0000-0000-0000-000000000000",
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 3600,
      })
    )
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");

    const forgedToken = `${forgedPayload}.fake_invalid_hmac_signature_hex_12345`;

    await context.addCookies([
      {
        name: DEMO_COOKIE_NAME,
        value: forgedToken,
        domain: "localhost",
        path: "/",
      },
    ]);

    await page.goto("/admin");
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    expect(page.url()).toContain("/login?next=%2Fadmin");
  });

  test("Scenario 4: Citizen persona cannot access administrative portals (/admin)", async ({ page, context }) => {
    await context.clearCookies();
    await authenticateAsDemoPersona(context, "citizen");

    // Attempt direct navigation to /admin
    await page.goto("/admin");

    // Must be redirected to own citizen dashboard
    await page.waitForURL((url) => url.pathname === "/dashboard/citizen", { timeout: 10_000 });
    expect(page.url()).toContain("/dashboard/citizen");

    // Verify admin content is NOT accessible
    await expect(page.getByText("System Observability & Compliance")).toHaveCount(0);
    await expect(page.getByText("Contractor Vetting Queue")).toHaveCount(0);
  });

  test("Scenario 5: Contractor persona cannot access municipal staff triage queue (/dashboard/staff/queue)", async ({ page, context }) => {
    await context.clearCookies();
    await authenticateAsDemoPersona(context, "contractor");

    // Attempt direct navigation to staff queue
    await page.goto("/dashboard/staff/queue");

    // Must be redirected to own contractor dashboard
    await page.waitForURL((url) => url.pathname === "/dashboard/contractor", { timeout: 10_000 });
    expect(page.url()).toContain("/dashboard/contractor");

    // Verify staff triage actions (e.g. Set Priority / Auto-Suggestions) are NOT accessible
    await expect(page.getByText("Municipal Triage Queue")).toHaveCount(0);
  });

  test("Scenario 6: Citizen detail view enforces privacy boundaries (no competitor bids or internal notes leaked)", async ({ page, context }) => {
    await context.clearCookies();
    await authenticateAsDemoPersona(context, "citizen");

    await page.goto("/dashboard/citizen/grievances/gr-101");

    // Citizens must never see bid amounts, competitor proposals, or bidding evaluation
    await expect(page.getByText(/Award Bid|Reject Bid|All Bids/i)).toHaveCount(0);
    await expect(page.getByText(/Contractor Auto-Suggestions|Top 5 Suggestions/i)).toHaveCount(0);
  });
});
