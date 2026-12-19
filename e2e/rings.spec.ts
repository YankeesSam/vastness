import { expect, test } from "@playwright/test";

// T-265 (VN-SCN-019): the faint rings of Jupiter, Uranus and Neptune drawn in each planet's equator plane at their
// PDS Rings Node radii; the canvas carries data-faint-rings with the planets whose rings are drawn.

const T = "2026-12-03T00:00:00Z";

test.describe("Faint rings", () => {
  test("VN-SCN-019: Jupiter's, Uranus's and Neptune's rings are drawn, a shader that compiles", async ({ page }) => {
    test.slow(); // three full pages in SwiftShader
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    const canvas = page.locator("canvas");
    for (const [id, km] of [
      [799, "250000"],
      [899, "300000"],
      [599, "600000"],
    ] as const) {
      await page.goto(`./?t=${T}&still=1&cam=${id},${km},20,25`);
      await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
      await expect(canvas).toHaveAttribute("data-faint-rings", "599,799,899", { timeout: 10_000 });
      await page.screenshot({ path: test.info().outputPath(`rings-${id}.png`) });
    }
    expect(errors).toEqual([]);
  });
});
