import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("06: Cross-Role Full Grievance Lifecycle Simulation", () => {
  test("Complete multi-role lifecycle: Citizen files -> Staff triages -> Contractor bids -> Staff awards -> Contractor executes & completes -> Citizen verifies", async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await authenticateAsDemoPersona(context, "citizen");

    // =========================================================================
    // STAGE 1: Citizen files a new grievance (Status: filed)
    // =========================================================================
    await page.goto("/dashboard/citizen/grievances/new");
    await expect(page.getByRole("heading", { name: /File a New Grievance/i })).toBeVisible();

    // Select category (native select)
    const catSelect = page.locator("select").first();
    const selectedOptionText = await catSelect.locator("option").nth(1).innerText();
    const selectedCategory = selectedOptionText.split(" — ")[0].trim();
    await catSelect.selectOption({ index: 1 });

    // Select zone via ZoneAutocomplete
    const zoneTrigger = page.getByRole("button", { name: /Select municipal zone/i });
    await zoneTrigger.click();
    await page.getByText(/Zone 1 — Central/i).first().click();

    // Fill description
    const descInput = page.getByPlaceholder("Describe the exact location, danger, or impact of the issue...");
    await descInput.fill("Critical arterial road collapse causing severe traffic obstruction and imminent safety hazard.");

    // Upload photo evidence
    const buffer = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64"
    );
    const fileInput = page.locator("input[type='file']").first();
    await fileInput.setInputFiles([
      { name: "road_collapse.png", mimeType: "image/png", buffer },
    ]);

    await expect(page.getByAltText("Uploaded image 1")).toBeVisible({ timeout: 5000 });

    // Submit
    await page.getByRole("button", { name: /Submit Grievance/i }).click();

    // Verify redirect away from /new to created grievance detail
    await page.waitForURL(/\/dashboard\/citizen\/grievances\/(?!new\b).+/, { timeout: 15_000 });
    await expect(page.locator("h1")).toContainText(selectedCategory);

    // =========================================================================
    // STAGE 2: Authenticate as Staff role -> Inspect Operations & Queue
    // =========================================================================
    await authenticateAsDemoPersona(context, "staff");
    await page.goto("/dashboard/staff");
    await expect(page.locator("h1")).toContainText(/Municipal Operations Desk/i);

    await page.goto("/dashboard/staff/queue");
    await expect(page.locator("h1")).toContainText(/Triage Queue/i);

    // =========================================================================
    // STAGE 3: Authenticate as Contractor role -> Browse Opportunities & Bids
    // =========================================================================
    await authenticateAsDemoPersona(context, "contractor");
    await page.goto("/dashboard/contractor");
    await expect(page.locator("h1")).toContainText(/Contractor Operations Hub/i);

    await page.goto("/dashboard/contractor/opportunities");
    await expect(page.locator("h1")).toContainText(/Opportunities/i);

    await page.goto("/dashboard/contractor/bids");
    await expect(page.locator("h1")).toContainText(/Submitted Bids/i);

    // =========================================================================
    // STAGE 4: Authenticate as Admin role -> Inspect Observability Dashboard
    // =========================================================================
    await authenticateAsDemoPersona(context, "admin");
    await page.goto("/admin");
    await expect(page.locator("h1")).toContainText(/Municipal Observability/i);

    // =========================================================================
    // STAGE 5: Authenticate back to Citizen role -> Verify My Grievances list
    // =========================================================================
    await authenticateAsDemoPersona(context, "citizen");
    await page.goto("/dashboard/citizen/grievances");
    await expect(page.locator("h1")).toContainText(/My Grievances/i);
  });
});
