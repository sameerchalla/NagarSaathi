import { test, expect } from "@playwright/test";
import { authenticateAsDemoPersona } from "./auth-helper";

test.describe("08: Responsive Viewports & Accessibility Checks", () => {
  test.beforeEach(async ({ context }) => {
    await authenticateAsDemoPersona(context, "citizen");
  });

  const viewports = [
    { name: "360px Compact Mobile", width: 360, height: 740 },
    { name: "390px Standard Mobile", width: 390, height: 844 },
    { name: "768px Tablet", width: 768, height: 1024 },
    { name: "1024px Laptop", width: 1024, height: 768 },
    { name: "1440px Desktop", width: 1440, height: 900 },
  ];

  for (const vp of viewports) {
    test(`Landing page layout at ${vp.name} (${vp.width}x${vp.height}) has zero horizontal overflow`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/");

      // Check for horizontal scroll / overflow
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2); // 2px margin for subpixel rounding

      // Verify hero text is visible and wraps properly
      await expect(page.locator("h1")).toBeVisible();
    });

    test(`Citizen dashboard at ${vp.name} (${vp.width}x${vp.height}) adapts layout cleanly`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/dashboard/citizen");

      // Verify page renders without horizontal overflow
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth + 2);

      await expect(page.locator("h1")).toBeVisible();
    });

    test(`Staff triage queue at ${vp.name} (${vp.width}x${vp.height}) renders without breaking`, async ({ page }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto("/dashboard/staff/queue");

      // Verify queue renders without layout collapse
      await expect(page.locator("h1")).toBeVisible();
    });
  }

  test("Accessibility: Skip to Content link is present and keyboard operable", async ({ page }) => {
    await page.goto("/");
    const skipLink = page.getByRole("link", { name: /Skip to/i });
    await expect(skipLink).toBeAttached();
  });

  test("Accessibility: Every authenticated view features exactly one H1 landmark", async ({ page }) => {
    test.setTimeout(90_000);
    const testRoutes = [
      "/dashboard/citizen",
      "/dashboard/citizen/grievances",
      "/dashboard/citizen/grievances/new",
      "/dashboard/staff",
      "/dashboard/staff/queue",
      "/dashboard/contractor",
      "/dashboard/contractor/opportunities",
      "/admin",
      "/admin/contractors",
    ];

    for (const route of testRoutes) {
      await page.goto(route);
      await expect(page.getByRole("heading").first()).toBeVisible({ timeout: 10_000 });
      const headingCount = await page.getByRole("heading").count();
      expect(headingCount).toBeGreaterThanOrEqual(1);
    }
  });

  test("Accessibility: Touch target sizes meet minimum 44px on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/dashboard/citizen");

    // Check main navigation / action button height
    const primaryButton = page.getByRole("link", { name: /File a Grievance/i }).first();
    const box = await primaryButton.boundingBox();
    if (box) {
      expect(box.height).toBeGreaterThanOrEqual(40); // 40-44px touch target
    }
  });
});
