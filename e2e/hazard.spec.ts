import { expect, test } from "@playwright/test";

// T-121 (VN-EXT-019): the impact hazard layer: fireballs on Earth, Scout's sampled orbits about the Sun, and the
// Sentry and Scout lists in the panel.

test.describe("Impact hazard", () => {
  test("VN-EXT-019: fireballs on Earth, Scout orbits drawn, Sentry and Scout listed", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2026-12-03T00:00:00Z&cam=399,4e4,30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmlosi");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const region = page.getByRole("region", { name: "Impact hazard" });
    await expect(region).toContainText("Sentry impact risk");
    await expect(region).toContainText("Scout new objects");
    await expect(region).toContainText(/\d+ fireballs reported by US Government sensors/);
    await expect(canvas).toHaveAttribute("data-hazard", /^[1-9]\d*:[1-9]\d*$/);
    await page.screenshot({ path: test.info().outputPath("hazard-earth.png") });
    await region.getByText("Show the list").first().click();
    await expect(region.getByRole("list").first().getByRole("listitem").first()).toContainText("Palermo");
    expect(errors).toEqual([]);
  });
});
