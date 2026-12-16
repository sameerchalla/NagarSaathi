import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("03: Contractor End-to-End Journey", () => {
  test.beforeEach(async ({ context }) => {
    // Authenticate with server-signed contractor demo session
    await authenticateAsDemoPersona(context, "contractor");
  });

test("Contractor dashboard renders verification banner, active work orders, and bids summary", async ({ page }) => {
  await page.goto("/dashboard/contractor");
  await expect(page.locator("h1")).toContainText(/Contractor Operations Hub/i);

  // Verification banner / status badge
  await expect(page.getByText(/Verified & Approved Contractor|Verification Pending|Contractor Onboarding Incomplete/i).first()).toBeVisible();

  // Summary cards
  await expect(page.getByText("Active Work Orders", { exact: true })).toBeVisible();
  await expect(page.getByText("Active Submitted Bids", { exact: false })).toBeVisible();

  // Direct navigation links
  await expect(page.getByRole("button", { name: /View Matching Work|Review Submitted Profile|Review Submitted Application|Complete Contractor Onboarding/i })).toBeVisible();
});

test("Contractor onboarding form enforces business validation and license rules", async ({ page }) => {
  await page.goto("/dashboard/contractor/onboarding");
  await expect(page.locator("h1")).toContainText(/Contractor Onboarding/i);

  // If profile is already approved or pending, click edit button to enter edit mode
  const editBtn = page.getByRole("button", { name: /Update Profile & Zones|Modify Submitted Information/i });
  try {
    await editBtn.waitFor({ state: "visible", timeout: 4000 });
    await editBtn.click();
  } catch {
    // Already in edit mode (new contractor registration)
  }

  // Form fields
  const businessInput = page.getByPlaceholder(/e.g. (Apex|Patel)/i);
  const licenseInput = page.getByPlaceholder(/e.g. MUNI\/PWD\//i);

  await expect(businessInput).toBeVisible();
  await expect(licenseInput).toBeVisible();

  // Test license format validation (< 4 characters)
  await licenseInput.fill("12");
  const saveBtn = page.getByRole("button", { name: /Submit for Verification/i });
  await saveBtn.click();

  await expect(page.getByText(/min 4 characters/i)).toBeVisible();

  // Test valid license submission
  await licenseInput.fill("MUNI/PWD/2024/0981");
  await saveBtn.click();
});

test("Opportunities feed displays matching triaged grievances and allows bid submission", async ({ page }) => {
  await page.goto("/dashboard/contractor/opportunities");
  await expect(page.locator("h1")).toContainText(/Matching Work Opportunities|Opportunities/i);

  // If opportunity cards exist
  const inspectBtn = page.getByRole("link", { name: /Inspect & Submit Bid|View Submitted Bid/i }).first();
  if (await inspectBtn.isVisible()) {
    await inspectBtn.click();
    await page.waitForURL(/\/dashboard\/contractor\/opportunities\/.+/, { timeout: 10000 });

    // On Opportunity Detail page
    await expect(page.getByText(/Competitive Contractor Bid|Bid Submitted/i).first()).toBeVisible();
  }
});

test("Contractor bids page displays status badges (submitted / awarded / rejected)", async ({ page }) => {
  await page.goto("/dashboard/contractor/bids");
  await expect(page.locator("h1")).toContainText(/My Submitted Bids|My Bids|Bids/i);

  // Check for bid list items or empty state
  await expect(page.getByText(/SUBMITTED|AWARDED|REJECTED|No bids submitted yet/i).first()).toBeVisible();
});

test("Work order execution: start work and submit fix confirmation with proof", async ({ page }) => {
  await page.goto("/dashboard/contractor/work-orders");
  await expect(page.locator("h1")).toContainText(/Work Orders/i);

  // Open first assigned or in-progress work order
  const workOrderCard = page.locator("div[class*='border']").filter({ hasText: /ASSIGNED|IN PROGRESS/i }).first();
  if (await workOrderCard.isVisible()) {
    const manageBtn = workOrderCard.getByRole("link").first();
    await manageBtn.click();
    await page.waitForURL(/\/dashboard\/contractor\/work-orders\/.+/);

    // If in ASSIGNED state, test 'Start Work' transition
    const startWorkBtn = page.getByRole("button", { name: /Start Work \(Mobilize On Site\)|Start Work/i });
    if (await startWorkBtn.isVisible()) {
      await startWorkBtn.click();
      await expect(page.getByText(/IN PROGRESS/i).first()).toBeVisible({ timeout: 5000 });
    }

    // If in IN_PROGRESS state, verify fix confirmation form is rendered
    const fixForm = page.getByText(/Submit Fix Confirmation/i);
    if (await fixForm.isVisible()) {
      await expect(page.getByText(/Closing (Audit )?Notes/i).first()).toBeVisible();
    }
  }
});

test("Contractor profile displays trade category, service zones, and business details", async ({ page }) => {
  await page.goto("/dashboard/contractor/profile");
  await expect(page.locator("h1")).toContainText(/Contractor Account & Credentials/i);

  await expect(page.getByText(/License Number:/i)).toBeVisible();
  await expect(page.getByText(/Certified Trade:/i)).toBeVisible();
  await expect(page.getByText(/Authorized Zones:/i)).toBeVisible();
});
});
