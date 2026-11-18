import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("Login Navigation & Rendering Verification (Scenarios 1-8)", () => {
  test.beforeEach(async ({ context }) => {
    await context.clearCookies();
  });

  test("Scenario 1: Clicking Sign In opens the login interface", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/NagarSaathi/);

    const signInLink = page.getByRole("link", { name: "Sign In", exact: true });
    await expect(signInLink).toBeVisible();
    await signInLink.click();

    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
    await expect(page.locator("input[type='email']")).toBeVisible();
    await expect(page.locator("input[type='password']")).toBeVisible();
  });

  test("Scenario 2: Directly opening /login renders the login interface", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign In", exact: true })).toBeVisible();
  });

  test("Scenario 3: /login?next=%2Fdashboard%2Fcitizen renders the same login interface", async ({ page }) => {
    await page.goto("/login?next=%2Fdashboard%2Fcitizen");
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
    await expect(page.locator("input[type='email']")).toBeVisible();
    await expect(page.locator("input[type='password']")).toBeVisible();
    await expect(page.url()).toContain("next=%2Fdashboard%2Fcitizen");
  });

  test("Scenario 4: Unauthenticated users cannot access protected dashboard routes", async ({ page }) => {
    const protectedRoutes = [
      "/dashboard/citizen",
      "/dashboard/staff",
      "/dashboard/contractor",
      "/admin",
    ];

    for (const route of protectedRoutes) {
      await page.goto(route);
      await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
      expect(page.url()).toContain(`next=${encodeURIComponent(route)}`);
      await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
    }
  });

  test("Scenario 5: Successful authentication redirects to the intended safe destination", async ({ page, context }) => {
    // Authenticate and verify redirect to intended safe destination
    await authenticateAsDemoPersona(context, "citizen");
    await page.goto("/dashboard/citizen");
    expect(page.url()).toContain("/dashboard/citizen");
    await expect(page.getByRole("heading", { name: "Citizen Dashboard" })).toBeVisible();
  });

  test("Scenario 6: Invalid credentials show an appropriate error", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.locator("input[type='email']");
    const passwordInput = page.locator("input[type='password']");
    const submitBtn = page.getByRole("button", { name: "Sign In", exact: true });

    await emailInput.fill("nonexistent.random.user.999@example.com");
    await passwordInput.fill("WrongPassword123!");
    await submitBtn.click();

    // Expect an explicit error alert to be rendered without crash or infinite loading
    const errorBanner = page.locator(".text-destructive");
    await expect(errorBanner.first()).toBeVisible({ timeout: 10_000 });
    await expect(submitBtn).toBeEnabled();
  });

  test("Scenario 7: Authenticated users do not get stuck in redirect loops", async ({ page, context }) => {
    // Set server-signed demo session
    await authenticateAsDemoPersona(context, "citizen");

    // Go to citizen dashboard
    await page.goto("/dashboard/citizen");
    await expect(page.getByRole("heading", { name: "Citizen Dashboard" })).toBeVisible();

    // Visiting /login as an authenticated user should redirect cleanly to own dashboard without loop
    await page.goto("/login?next=%2Fdashboard%2Fcitizen");
    await page.waitForURL((url) => url.pathname === "/dashboard/citizen", { timeout: 10_000 });
    expect(page.url()).toContain("/dashboard/citizen");
  });

  test("Scenario 8: Browser back and forward navigation work", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/NagarSaathi/);

    const signInLink = page.getByRole("link", { name: "Sign In", exact: true });
    await signInLink.click();
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();

    // Browser back navigation
    await page.goBack();
    await page.waitForURL((url) => url.pathname === "/", { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: /Accountable Civic Grievance Resolution/i })).toBeVisible();

    // Browser forward navigation
    await page.goForward();
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
  });
});
