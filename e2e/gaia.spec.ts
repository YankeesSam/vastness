import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-122 (VN-EXT-020): the Gaia DR3 neighbourhood. Inside the solar system only the bright-star sky is drawn; with
// the camera 1e15 km (32 pc) from the Sun the neighbourhood's stars are drawn at their distances.

const GAIA_COUNT = "28957";

test.describe("Gaia neighbourhood", () => {
  test("VN-EXT-020: hidden inside the solar system, drawn once the camera has left it", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200)); // a shader that does not compile
    });
    await page.goto("./?t=2026-12-03T00:00:00Z&cam=10,1e9,30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmls");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-stars", /^\d+$/, { timeout: 10_000 });
    await expect(canvas).not.toHaveAttribute("data-gaia", /.*/);

    await page.goto("./?t=2026-12-03T00:00:00Z&cam=10,1e15,30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmls");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-gaia", GAIA_COUNT, { timeout: 20_000 });
    await page.screenshot({ path: test.info().outputPath("gaia-neighbourhood.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-023: the neighbours move with the star epoch slider", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    await page.goto("./?t=2026-12-03T00:00:00Z&cam=10,1e14,30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmls");
    await expect(canvas).toHaveAttribute("data-gaia", GAIA_COUNT, { timeout: 20_000 });
    // 2026-12-03 is 26.9 Julian years after J2000
    await expect(canvas).toHaveAttribute("data-gaia-epoch", "27", { timeout: 10_000 });
    await page.screenshot({ path: test.info().outputPath("gaia-today.png") });
    const dialog = await openLayers(page, "Sky and quality");
    await dialog.getByRole("slider", { name: "Star epoch, years from now" }).fill("10000");
    await expect(canvas).toHaveAttribute("data-gaia-epoch", "10027");
    await page.keyboard.press("Escape");
    await page.screenshot({ path: test.info().outputPath("gaia-10000-on.png") });
    expect(errors).toEqual([]);
  });
});
