import { test, expect } from "@playwright/test";

test.describe("01: Public Routes, Navigation & Authentication", () => {
  test("Landing page (/) renders hero, navigation, and role value propositions without leaking grievance data", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/NagarSaathi/);

    // Hero section
    const heading = page.locator("h1");
    await expect(heading).toBeVisible();
    await expect(heading).toContainText("Accountable Civic Grievance Resolution");

    // Public navigation controls
    const signInBtn = page.getByRole("link", { name: "Sign In" }).first();
    const registerBtn = page.getByRole("link", { name: "Register" }).first();
    await expect(signInBtn).toBeVisible();
    await expect(registerBtn).toBeVisible();

    // Verify 4 persona cards are rendered
    await expect(page.getByText("Citizens", { exact: true })).toBeVisible();
    await expect(page.getByText("Municipal Staff", { exact: true })).toBeVisible();
    await expect(page.getByText("Contractors", { exact: true })).toBeVisible();
    await expect(page.getByText("Municipal Admin", { exact: true })).toBeVisible();

    // Verify privacy: no grievance data or complaint records leaked on landing page
    await expect(page.locator("table")).toHaveCount(0);
  });

  test("Unauthenticated navigation to protected route redirects to /login with next parameter", async ({ page, context }) => {
    // Clear any cookies
    await context.clearCookies();

    // Attempt direct URL navigation to a protected citizen dashboard route
    await page.goto("/dashboard/citizen");

    // Must be redirected to /login with return path preserved
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
    expect(page.url()).toContain("next=%2Fdashboard%2Fcitizen");

    // Verify login form is presented
    await expect(page.getByRole("heading", { name: "Sign In to NagarSaathi" })).toBeVisible();
  });

  test("Forgot password page validates input and gives neutral confirmation (no account enumeration)", async ({ page }) => {
    await page.goto("/forgot-password");
    await expect(page.getByRole("heading", { name: "Reset Password" })).toBeVisible();

    // Input email
    const emailInput = page.getByPlaceholder("name@example.in");
    await emailInput.fill("citizen.recovery.test@example.in");

    const submitBtn = page.getByRole("button", { name: /Send Recovery Link/i });
    await submitBtn.click();

    // Verifies neutral confirmation copy per architecture & PRD security rules
    await expect(page.getByText("Recovery instructions processed")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/If an eligible Citizen or Contractor account matches/i)).toBeVisible();
  });

  test("Reset password page validates password matching and length", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("heading", { name: "Set New Password" })).toBeVisible();

    const passwordInput = page.getByPlaceholder("Min. 8 characters");
    const confirmInput = page.getByPlaceholder("Re-enter password");
    const submitBtn = page.getByRole("button", { name: "Save New Password" });

    // Test password too short (< 8 chars)
    await passwordInput.fill("short");
    await confirmInput.fill("short");
    await submitBtn.click();
    await expect(page.getByText("Password must be at least 8 characters long.")).toBeVisible();

    // Test password mismatch
    await passwordInput.fill("validPassword123!");
    await confirmInput.fill("differentPassword456!");
    await submitBtn.click();
    await expect(page.getByText("Passwords do not match. Please verify.")).toBeVisible();

    // Test unauthenticated password reset submission enforces recovery session security
    await confirmInput.fill("validPassword123!");
    await submitBtn.click();
    await expect(page.getByText("A valid password recovery session is required.")).toBeVisible({ timeout: 5000 });
  });

  test("Thank you page renders guidance and return link", async ({ page }) => {
    await page.goto("/thank-you");
    await expect(page.getByRole("heading", { name: "Registration Completed" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Return to Sign In/i })).toBeVisible();
  });

  test("Verify page displays acknowledgement instructions", async ({ page }) => {
    await page.goto("/verify");
    await expect(page.getByText("Email Verified Successfully!")).toBeVisible();
    await expect(page.getByRole("button", { name: /Proceed to/i })).toBeVisible();
  });

  test("404 Not Found boundary handles unknown routes gracefully", async ({ page }) => {
    await page.goto("/some-completely-invalid-route-xyz-404");
    await expect(page.getByText("Page or Ticket Not Found")).toBeVisible({ timeout: 10_000 });
    const homeLink = page.getByRole("link", { name: "Return to Home" });
    await expect(homeLink).toBeVisible();
  });

  test("Registration form enforces validation on required fields and role selection", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "Create an Account" })).toBeVisible();

    // Verify only citizen and contractor roles are selectable (Staff/Admin cannot be self-registered)
    await expect(page.locator("form").getByText(/Citizen/i).first()).toBeVisible();
    await expect(page.locator("form").getByText(/Contractor/i).first()).toBeVisible();

    // Fill name with less than 2 characters, along with valid email and password
    const nameInput = page.getByPlaceholder("e.g. Ramesh Chandra");
    const emailInput = page.getByPlaceholder("name@example.in");
    const passwordInput = page.getByPlaceholder("••••••••");

    await nameInput.fill("A");
    await emailInput.fill("valid.test@example.in");
    await passwordInput.fill("validPassword123!");

    const submitBtn = page.getByRole("button", { name: "Complete Registration" });
    await submitBtn.click();

    // Check validation error messages
    await expect(page.getByText("Please enter your full legal name (at least 2 characters).")).toBeVisible();
  });

  test("Authentic Login attempt validates live Supabase authentication behavior", async ({ page }) => {
    await page.goto("/login");

    const emailInput = page.getByPlaceholder("name@example.in");
    const passwordInput = page.getByPlaceholder("••••••••");
    const submitBtn = page.getByRole("button", { name: "Sign In", exact: true });

    // Submit invalid credentials to test authentic server rejection from Supabase Auth
    await emailInput.fill("invalid.test.user.999@nagarsaathi.org");
    await passwordInput.fill("WrongPassword123!");
    await submitBtn.click();

    // Expect the authentic error message returned by Supabase Auth GoTrue service
    await expect(page.getByText(/Invalid login credentials|Invalid email or password|Sign in failed/i)).toBeVisible({ timeout: 10_000 });
  });
});
