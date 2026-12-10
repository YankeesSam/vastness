import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-221 (VN-SCN-012): objects drawn where Earth sees them, and the panel says how long ago that place was.
// T-223 (VN-SCN-013): the light sphere from a chosen date and the radio bubble since 1936, with their tab.

const T = "2026-08-01T00:00:00Z";

test.describe("Light travel", () => {
  test("VN-SCN-012: with the layer on, Neptune is drawn as it was about 4 hours ago", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    await page.goto(`./?t=${T}&still=1&cam=899,4e5,0,30#v=1&t=${T}&p=1&s=899&l=bmlj`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-lighttime", /^[1-9]\d*$/, { timeout: 10_000 });
    const note = page.getByRole("region", { name: "Info" }).getByText(/Drawn where Earth sees it/);
    await expect(note).toContainText(/at its place 4 h \d\d m \d\d s ago/);
    await page.screenshot({ path: test.info().outputPath("lighttime-neptune.png") });
    // the switch is in the Layers popover; off, the note and the attribute go
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Where Earth sees them (light-time)" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).not.toHaveAttribute("data-lighttime", /.*/);
    await expect(page.getByText(/Drawn where Earth sees it/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("VN-SCN-013: the light sphere from a linked date and the radio bubble, drawn and listed", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    await page.goto(`./?t=${T}&still=1&cam=10,2e15,0,30#v=1&t=${T}&p=1&l=bmlsq&y=1986-05-04`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // 1986-05-04 to 2026-08-01 is 40.2 years; 1936-08-01 to it 90.0
    await expect(canvas).toHaveAttribute("data-light-sphere", "40.2,90", { timeout: 10_000 });
    const labels = page.getByTestId("deep-labels");
    await expect(labels.getByText("Light from 1986-05-04 · 40.2 ly")).toBeVisible();
    await expect(labels.getByText("Radio bubble since 1936 · 90 ly")).toBeVisible();
    const tab = page.getByRole("region", { name: "Light sphere" });
    await expect(tab.getByRole("list", { name: "Stars reached by radio bubble" })).toContainText(
      "Proxima Centauri, 4.25 ly: reached in 1940",
    );
    await page.screenshot({ path: test.info().outputPath("lightsphere.png") });
    // a new date moves the sphere and goes into the link
    await tab.getByLabel(/Light that left Earth on/).fill("2016-08-01");
    await expect(canvas).toHaveAttribute("data-light-sphere", "10,90");
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toContain("y=2016-08-01");
    expect(errors).toEqual([]);
  });
});
