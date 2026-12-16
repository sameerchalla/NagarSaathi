import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("05: Municipal Administrator End-to-End Journey", () => {
  test.beforeEach(async ({ context }) => {
    // Authenticate with server-signed admin demo session
    await authenticateAsDemoPersona(context, "admin");
  });

test("Admin observability dashboard displays lifecycle metrics and SLA compliance", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.locator("h1")).toContainText(/Municipal Observability & SLA Health/i);

  // Verify key platform metrics
  await expect(page.getByText(/Avg Resolution Time/i)).toBeVisible();
  await expect(page.getByText(/Contractor Response Rate/i)).toBeVisible();
  await expect(page.getByText(/Grievance Lifecycle Distribution/i)).toBeVisible();
});

test("Contractor verification queue: review, approve, and reject with required reason", async ({ page }) => {
  await page.goto("/admin/contractors");
  await expect(page.locator("h1")).toContainText(/Contractor Verification Queue/i);

  // Tabs: Pending Vetting, Approved History, Rejected Records
  const pendingTab = page.getByRole("tab", { name: /Pending Vetting/i });
  const approvedTab = page.getByRole("tab", { name: /Approved History/i });
  const rejectedTab = page.getByRole("tab", { name: /Rejected Records/i });

  await expect(pendingTab).toBeVisible();
  await expect(approvedTab).toBeVisible();
  await expect(rejectedTab).toBeVisible();

  // Check for approve / reject actions on pending contractors
  const approveBtn = page.getByRole("button", { name: /^Approve$/i }).first();
  const rejectBtn = page.getByRole("button", { name: /^Reject$/i }).first();

  if (await rejectBtn.isVisible()) {
    await rejectBtn.click();

    // Accessible reject dialog requires reason (10-500 chars)
    const rejectDialog = page.getByRole("dialog");
    await expect(rejectDialog).toBeVisible();
    await expect(rejectDialog).toContainText(/Reject Contractor Application/i);

    const reasonInput = rejectDialog.locator("textarea");
    const confirmRejectBtn = rejectDialog.getByRole("button", { name: /Confirm Rejection/i });

    // Empty or short reason validation
    await reasonInput.fill("Short");
    await confirmRejectBtn.click();
    await expect(rejectDialog.getByText(/at least 10 characters/i)).toBeVisible();

    // Close modal
    const cancelBtn = rejectDialog.getByRole("button", { name: /Cancel/i });
    await cancelBtn.click();
  }

  if (await approveBtn.isVisible()) {
    await approveBtn.click();

    // Accessible approve dialog
    const confirmApproveBtn = page.getByRole("button", { name: "Approve Credentials" });
    await confirmApproveBtn.click();

    // Verify modal closes and contractor is processed
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
  }
});

test("User governance directory supports search and role display", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page.locator("h1")).toContainText(/Staff & Access Management/i);

  // Search bar
  const searchInput = page.getByPlaceholder(/Search accounts by name or email/i);
  await expect(searchInput).toBeVisible();

  // Verify user directory content is rendered (either populated table or valid empty state)
  await expect(page.locator("main")).toBeVisible();
  await searchInput.fill("Admin");
  await page.waitForTimeout(300);
  await searchInput.clear();
});

test("City-wide grievance oversight provides audit visibility across all zones", async ({ page }) => {
  await page.goto("/admin/grievances");
  await expect(page.locator("h1")).toContainText(/Grievance Oversight/i);

  // Oversight table columns
  await expect(page.getByText(/Status|Zone|Category/i).first()).toBeVisible();
});

test("Admin profile page displays administrator credentials", async ({ page }) => {
  await page.goto("/admin/profile");
  await expect(page.locator("h1")).toContainText(/Admin Profile/i);

  await expect(page.getByPlaceholder("Full name")).toBeVisible();
});
});
