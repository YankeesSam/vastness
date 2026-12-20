import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-270 (VN-SCN-022): the habitable zone and frost line layer. Off by default. From above the inner solar system the
// Sun's conservative habitable zone (Kopparapu et al. 2013) and the frost line (Hayashi 1981) are drawn and labelled.

const T = "2026-06-01T00:00:00Z";

test.describe("Habitable zone and frost line", () => {
  test("VN-SCN-022: the Sun's zone and frost line as labelled rings", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");

    await page.goto(`./?t=${T}&still=1&cam=10,1.2e9,0,70`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-habitable", /.*/);

    await page.goto(`./?t=${T}&still=1&cam=10,1.2e9,0,70&layers=bodies,markers,labels,orbits,habitable`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-habitable", "0.98-1.71,2.7", { timeout: 10_000 });
    await expect(labels.getByText("Habitable zone 0.98–1.71 AU")).toBeVisible();
    await expect(labels.getByText("Frost line 2.7 AU")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("habitable-inner.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-022: the layer switch is in the Layers popover and a shared link keeps it", async ({ page }) => {
    await page.goto(`./?t=${T}&still=1#v=1&t=${T}&p=1&l=bmlH`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-habitable", "0.98-1.71,2.7", { timeout: 10_000 });
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Habitable zone and frost line" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).not.toHaveAttribute("data-habitable", /.*/);
  });
});
