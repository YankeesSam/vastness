import { expect, test } from "@playwright/test";

// T-053 (VN-CAM-005): the preset views in the real scene.

test.describe("preset views", () => {
  test("VN-CAM-005: whole system top-down, heliopause and Earth-Moon", async ({ page }) => {
    test.slow(); // three fly-tos in SwiftShader; with the stars (T-064) it nears 30 s when every worker is busy
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const views = page.getByRole("region", { name: "Views" });
    for (const [name, follow, distance] of [
      ["Whole system", "10", "1.219e+10"],
      ["Heliopause (Voyagers)", "10", "7.218e+10"],
      ["Earth and Moon", "399", "1.090e+6"],
    ] as const) {
      await views.getByRole("button", { name, exact: true }).click();
      await expect(canvas).toHaveAttribute("data-follow", follow);
      await expect(canvas).toHaveAttribute("data-camera-distance", distance);
      await page.waitForTimeout(300);
      await page.screenshot({ path: test.info().outputPath(`preset-${follow}-${name.split(" ")[0]}.png`) });
    }
  });

  test("VN-TIM-006: Pale Blue Dot sets the time and looks at Earth from Voyager 1 (T-247)", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const famous = page.getByRole("list", { name: "Famous views" });
    await expect(famous.getByRole("button")).toHaveText(["Pale Blue Dot", "The Day the Earth Smiled"]);
    await famous.getByRole("button", { name: "Pale Blue Dot" }).click();
    const bar = page.getByRole("contentinfo", { name: "Time" });
    await expect(bar.locator("time")).toHaveText("1990-02-14 04:48:00 UTC");
    await expect(canvas).toHaveAttribute("data-follow", "399");
    // about 40 AU, 6 billion km, from Earth
    await expect(canvas).toHaveAttribute("data-camera-distance", /^[56]\.\d{3}e\+9$/);
    await expect(page.locator("[data-famous]")).toContainText("Pale Blue Dot");
    await page.waitForTimeout(300);
    await page.screenshot({ path: test.info().outputPath("pale-blue-dot.png") });
    expect(errors).toEqual([]);
  });
});
