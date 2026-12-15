import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-255 (VN-SCN-017): the constellations layer, off by default: figures, boundaries and names on the star background;
// turned on from the Layers popover. T-283 (VN-SCN-027): Earth's transit zone layer marks Wolf 359.

const at = (layers: string, cam = "399,2e5,355,0") =>
  `./?t=2026-12-03T00:00:00Z&cam=${cam}&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=${layers}`;

test.describe("Constellations", () => {
  test("VN-SCN-017: off by default; on, the figures are drawn and Orion is named", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    const canvas = page.locator("canvas");
    await page.goto(at("bmls"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-constellations", /.*/);

    const dialog = await openLayers(page);
    await dialog.getByRole("checkbox", { name: "Constellations" }).check();
    await expect(canvas).toHaveAttribute("data-constellations", /^\d{3}$/, { timeout: 10_000 });
    await page.keyboard.press("Escape");
    const labels = page.getByTestId("deep-labels");
    await expect(labels.getByText("Orion", { exact: true })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("constellations.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-027: the transit zone layer marks Wolf 359", async ({ page }) => {
    test.slow();
    const canvas = page.locator("canvas");
    await page.goto(at("bmlsz", "399,2e5,70,0"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-transitzone", /^[1-9]\d*$/, { timeout: 10_000 });
    await expect(page.getByTestId("deep-labels").getByText(/^Wolf 359 · sees Earth transit/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("transitzone.png") });
  });
});
