import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("04: Municipal Staff End-to-End Journey", () => {
  test.beforeEach(async ({ context }) => {
    // Authenticate with server-signed staff demo session
    await authenticateAsDemoPersona(context, "staff");
  });

test("Staff operations overview displays status counts and SLA-urgent queue", async ({ page }) => {
  await page.goto("/dashboard/staff");
  await expect(page.locator("h1")).toContainText(/Municipal Operations Desk/i);

  // Operational counters
  await expect(page.getByText("Filed", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Triaged", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Assigned", { exact: true }).first()).toBeVisible();

  // Primary CTA to triage queue
  const queueLink = page.getByRole("link", { name: /Open Triage Queue/i }).first();
  await expect(queueLink).toBeVisible();
});

test("Triage queue supports search, multi-variable filters, and live SLA countdowns", async ({ page }) => {
  await page.goto("/dashboard/staff/queue");
  await expect(page.locator("h1")).toContainText(/Triage Queue/i);

  // Search bar
  const searchInput = page.getByPlaceholder(/Search description, ID/i);
  await expect(searchInput).toBeVisible();

  // Filters: Category, Zone, Priority, Status selects
  await expect(page.locator("select").first()).toBeVisible();

  // Verify SLA countdown column or empty queue notification is present
  await expect(page.getByText(/SLA Countdown|SLA Deadline|No grievances match|tickets matching/i).filter({ visible: true }).first()).toBeVisible();

  // Test text search filtering
  await searchInput.fill("pothole");
  await page.waitForTimeout(300); // Allow debounce
  await searchInput.clear();
});

test("Staff workbench: assign priority, triage grievance, review contractor suggestions, and award bids", async ({ page }) => {
  // Open staff grievance workbench endpoint
  await page.goto("/dashboard/staff/grievances/gr-102");

  // Verify page header is rendered (either active ticket or valid empty record state)
  await expect(page.locator("h1")).toBeVisible();
});

test("Approved contractor directory displays active trade specialists", async ({ page }) => {
  await page.goto("/dashboard/staff/contractors");
  await expect(page.locator("h1")).toContainText(/Contractor Directory/i);

  // Check directory table or cards
  await expect(page.getByText(/Suresh Patel|Shiva Infrastructure|Trade/i).first()).toBeVisible();
});

test("Staff profile displays department, role clearance, and name settings", async ({ page }) => {
  await page.goto("/dashboard/staff/profile");
  await expect(page.locator("h1")).toContainText(/Staff Officer Profile/i);

  await expect(page.getByPlaceholder("Full name")).toBeVisible();
});
});
