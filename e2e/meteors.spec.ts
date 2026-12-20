import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-269 (VN-SCN-021): the meteor streams layer. Off by default. From above the inner solar system the four streams
// (eta-Aquariids, Perseids, Orionids, Geminids) cross Earth's orbit, each labelled with its IMO peak and radiant; on
// the night of the Perseid maximum Earth sits in the Perseid stream.

const view = (t: string, cam: string, layers = "bodies,markers,labels,orbits,meteors") =>
  `./?t=${t}&still=1&cam=${cam}&layers=${layers}`;

test.describe("Meteor shower streams", () => {
  test("VN-SCN-021: four streams across Earth's orbit with peaks and radiants", async ({ page }) => {
    test.slow(); // three full pages in SwiftShader
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");

    await page.goto(`./?t=2026-08-13T03:00:00Z&still=1&cam=10,4e8,0,80`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-meteors", /.*/);

    await page.goto(view("2026-08-13T03:00:00Z", "10,4e8,0,80"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-meteors", "ETA,PER,ORI,GEM", { timeout: 10_000 });
    await expect(labels.getByText("Perseids · peak Aug 13 · radiant RA 48°, Dec +58°")).toBeVisible();
    await expect(labels.getByText("Geminids · peak Dec 14 · radiant RA 112°, Dec +33°")).toBeVisible();
    await expect(labels.getByText(/^η-Aquariids · peak May 6/)).toBeVisible();
    await expect(labels.getByText(/^Orionids · peak Oct 21/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("meteors-inner.png") });

    // the night of the Perseid maximum, near Earth: the stream runs past Earth
    await page.goto(view("2026-08-13T03:00:00Z", "399,3e7,30,40"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-meteors", /PER/, { timeout: 10_000 });
    await expect(labels.getByText(/^Perseids · peak Aug 13/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("meteors-perseids.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-021: the layer switch is in the Layers popover and a shared link keeps it", async ({ page }) => {
    const T = "2026-08-13T03:00:00Z";
    await page.goto(`./?t=${T}&still=1#v=1&t=${T}&p=1&l=bmlM`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-meteors", "ETA,PER,ORI,GEM", { timeout: 10_000 });
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Meteor shower streams" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).not.toHaveAttribute("data-meteors", /.*/);
  });
});
