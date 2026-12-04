import { expect, test } from "@playwright/test";

// VN-SCL-006: the "How vast is it?" tour drives the real scene: its first step sends a light pulse and runs time;
// Next steps on, and Escape skips back to the view as it was.
test("VN-SCL-006: the tour steps by keyboard and Escape puts the view back", async ({ page }) => {
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 30_000 });
  await page.getByRole("button", { name: "How vast is it?" }).click();
  const tour = page.getByRole("dialog", { name: /how vast is it/i });
  await expect(tour).toContainText("1 of 8");
  // T-155: the card is clear of the scale bar
  const a = (await tour.boundingBox())!;
  const b = (await page.getByRole("figure", { name: "Scale" }).boundingBox())!;
  const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  expect(apart).toBe(true);
  // the tour starts a light pulse from the Sun (its controls are in the Layers popover since T-152)
  await expect(canvas).not.toHaveAttribute("data-pulse", "");
  await expect(tour.getByRole("button", { name: "Next" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("2 of 8");
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
  await expect(canvas).toHaveAttribute("data-pulse", "");
});

// T-143 (VN-SCL-006, VN-EXT-026): on out past the heliopause and the Oort cloud to Proxima Centauri, with the
// comparison worked out from the ephemeris, and Alpha Centauri last.
test("VN-SCL-006: the walkthrough reaches Proxima and Alpha Centauri", async ({ page }) => {
  test.slow(); // several far views in SwiftShader
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2026-12-03T00:00:00Z&still=1");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 30_000 });
  await page.getByRole("button", { name: "How vast is it?" }).click();
  const tour = page.getByRole("dialog", { name: /how vast is it/i });
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("Past the heliopause");
  await expect(canvas).toHaveAttribute("data-heliosphere", "3", { timeout: 15_000 });
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("The Oort cloud");
  await expect(canvas).toHaveAttribute("data-oort", /^\d+$/, { timeout: 15_000 });
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("The nearest star");
  await expect(canvas).toHaveAttribute("data-follow", "9000001", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Proxima Centauri" })).toBeVisible();
  await expect(tour).toContainText(/Voyager 1, moving out at 16\.9 km\/s, would need about 75,000 years/, {
    timeout: 15_000,
  });
  await page.screenshot({ path: test.info().outputPath("tour-proxima.png") });
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("8 of 8");
  await expect(canvas).toHaveAttribute("data-follow", "9000002", { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Alpha Centauri A" })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("tour-alpha.png") });
  expect(errors).toEqual([]);
});
