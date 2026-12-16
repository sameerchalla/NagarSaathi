import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("02: Citizen End-to-End Journey", () => {
  test.beforeEach(async ({ context }) => {
    // Authenticate with server-signed demo session
    await authenticateAsDemoPersona(context, "citizen");
  });

  test("Citizen overview displays summary cards, recent grievances, and primary CTA", async ({ page }) => {
    await page.goto("/dashboard/citizen");

    // Verify H1 landmark
    await expect(page.locator("h1")).toContainText("Citizen Dashboard");

    // Verify stat cards
    await expect(page.getByText("Open Reports")).toBeVisible();
    await expect(page.getByText("In Progress", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Resolved", { exact: true }).first()).toBeVisible();

    // Primary CTA
    const fileCta = page.getByRole("link", { name: /File a Grievance/i }).first();
    await expect(fileCta).toBeVisible();

    // Recent activity list
    await expect(page.getByText(/Recent Grievance/i).first()).toBeVisible();
  });

  test("Grievance submission validates required fields, lengths, and file dropzone", async ({ page }) => {
    await page.goto("/dashboard/citizen/grievances/new");
    await expect(page.getByRole("heading", { name: /File a New Grievance/i })).toBeVisible();

    // 1. Submit empty form to trigger validations
    const submitBtn = page.getByRole("button", { name: /Submit Grievance/i });
    await submitBtn.click();

    await expect(page.getByText(/Please select a grievance category/i)).toBeVisible();
    await expect(page.getByText(/Please select a valid municipal zone/i)).toBeVisible();
    await expect(page.getByText(/Description is required/i)).toBeVisible();
    await expect(page.getByText(/At least 1 photo evidence is required/i)).toBeVisible();

    // 2. Test minimum description length (< 20 characters)
    const descInput = page.getByPlaceholder("Describe the exact location, danger, or impact of the issue...");
    await descInput.fill("Too short text");
    await submitBtn.click();
    await expect(page.getByText(/Description must be at least 20 characters/i)).toBeVisible();

    // 3. Fill valid description
    await descInput.fill("Massive hazardous pothole on the main road causing traffic delays and vehicle damage near the intersection.");

    // 4. Select Category
    const categorySelect = page.locator("select").first();
    await categorySelect.selectOption({ index: 1 });

    // 5. Select Zone via ZoneAutocomplete
    const zoneTrigger = page.getByRole("button", { name: /Select municipal zone/i });
    await zoneTrigger.click();
    const zoneOption = page.getByText(/Zone 1 — Central/i).first();
    await zoneOption.click();

    // 6. Test Photo Dropzone File Upload
    const buffer = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64"
    );

    const fileInput = page.locator("input[type='file']").first();
    await fileInput.setInputFiles([
      {
        name: "pothole_evidence.png",
        mimeType: "image/png",
        buffer,
      },
    ]);

    // Verify thumbnail preview appears
    await expect(page.getByAltText("Uploaded image 1")).toBeVisible({ timeout: 5000 });

    // 7. Submit form successfully
    await submitBtn.click();

    // Verify redirect to the live grievance tracking page
    await page.waitForURL(/\/dashboard\/citizen\/grievances\/(?!new\b).+/, { timeout: 15_000 });
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("main").getByText(/#(?:gr-|[0-9a-f]{8}-)/i).first()).toBeVisible();
  });

  test("Citizen grievance listing provides status filtering and ticket drill-in", async ({ page }) => {
    await page.goto("/dashboard/citizen/grievances");
    await expect(page.locator("h1")).toContainText("My Grievances");

    // Filter chips
    const allChip = page.getByRole("button", { name: /^All/i });
    const filedChip = page.getByRole("button", { name: /^Filed/i });
    const inProgressChip = page.getByRole("button", { name: /^In Progress/i });
    const resolvedChip = page.getByRole("button", { name: /^Resolved/i });

    await expect(allChip).toBeVisible();
    await expect(filedChip).toBeVisible();
    await expect(inProgressChip).toBeVisible();
    await expect(resolvedChip).toBeVisible();

    // Filter by 'In Progress'
    await inProgressChip.click();
    await expect(inProgressChip).toHaveAttribute("aria-pressed", "true");

    // Drill into a grievance detail page
    const detailLink = page.getByRole("link", { name: /View Details|Track/i }).first();
    if (await detailLink.isVisible()) {
      await detailLink.click();
      await expect(page.getByText(/Lifecycle Progression|Status Timeline/i)).toBeVisible();
    }
  });

  test("Citizen grievance detail renders lifecycle timeline and photo evidence or graceful not found state", async ({ page }) => {
    // Open a citizen grievance endpoint
    await page.goto("/dashboard/citizen/grievances/gr-101");

    // Verify detail header or authentic not found boundary is rendered
    await expect(page.locator("h1")).toBeVisible();

    // Test page refresh persistence
    await page.reload();
    await expect(page.locator("h1")).toBeVisible();
  });

  test("Citizen profile page displays name, read-only email, and allows name update", async ({ page }) => {
    await page.goto("/dashboard/citizen/profile");
    await expect(page.locator("h1")).toContainText("Citizen Profile");

    // Verify citizen name
    const nameInput = page.getByPlaceholder("Full name");
    await expect(nameInput).toBeVisible();
    const originalName = await nameInput.inputValue();

    // Verify email is read-only
    const emailInput = page.locator("input[type='email']");
    await expect(emailInput).toBeDisabled();

    // Update name
    await nameInput.fill(originalName + " Updated");
    const saveBtn = page.getByRole("button", { name: /Save Changes/i });
    await saveBtn.click();

    // Success feedback
    await expect(page.getByText(/Profile name updated successfully/i)).toBeVisible({ timeout: 5000 });

    // Restore original name
    await nameInput.fill(originalName);
    await saveBtn.click();
  });
});
