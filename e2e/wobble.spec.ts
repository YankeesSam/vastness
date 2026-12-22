import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-276 (VN-SCN-024): the Sun's wobble layer. Off by default. Close to the Sun, its path about the barycentre over
// 1900-2100 is drawn with the disc to scale, and the barycentre is marked with its distance in solar radii.
// Horizons (F3 against F2) puts the barycentre outside the Sun in 2022 and well inside it in 1990.

const VIEW = "still=1&cam=10,6e6,0,70";

test.describe("Sun's wobble", () => {
  test("VN-SCN-024: the path and the barycentre beside the Sun's disc", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const label = page.getByTestId("deep-labels").getByText(/^Barycentre, \d\.\d\d solar radii/);

    await page.goto(`./?t=2022-06-01T00:00:00Z&${VIEW}`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-wobble", /.*/);

    await page.goto(`./?t=2022-06-01T00:00:00Z&${VIEW}&layers=bodies,labels,wobble`);
    await expect(canvas).toHaveAttribute("data-wobble", /^[12]\.\d\d$/, { timeout: 20_000 });
    await expect(label).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("wobble-2022.png") });

    await page.goto(`./?t=1990-06-01T00:00:00Z&${VIEW}&layers=bodies,labels,wobble`);
    await expect(canvas).toHaveAttribute("data-wobble", /^0\.\d\d$/, { timeout: 20_000 });
    await expect(label).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("wobble-1990.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-024: the switch is in the Layers popover, a shared link keeps it, true scale only", async ({ page }) => {
    const t = "2022-06-01T00:00:00Z";
    await page.goto(`./?t=${t}&still=1#v=1&t=${t}&p=1&l=bmlW`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-wobble", /^[12]\.\d\d$/, { timeout: 20_000 });
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Sun's wobble" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).not.toHaveAttribute("data-wobble", /.*/);

    await page.goto(`./?t=${t}&${VIEW}&layers=bodies,labels,wobble&scale=exaggerated`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-scale-amount", "1.00");
    await expect(canvas).not.toHaveAttribute("data-wobble", /.*/);
  });
});
