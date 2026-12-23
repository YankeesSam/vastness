import { expect, test, type Page } from "@playwright/test";
import { openLayers } from "./layers";
import { presetCamera, PRESETS } from "../src/core/camera/presets";
import { directionAngles } from "../src/core/camera/orbit";
import { eclipticFromEquatorial, sceneFromEcliptic } from "../src/core/frames";
import { equatorialFromGalactic, unitFromLonLatDeg } from "../src/core/sky/galactic";

// T-066 (VN-SCN-005, VN-SCN-006, VN-SCN-007): visual regression baselines at a fixed time, in SwiftShader, for the
// user's review: every preset view with the stars on, the Sun and its glow up close, and Saturn with its rings.
// Panels, bars and the scale bar are masked, as in the F5 views (e2e/scale.spec.ts).

const T = "2026-01-01T00:00:00Z";
const STAR_COUNT = "8404";

async function shot(page: Page, cam: string, layers: string, t = T): Promise<Buffer> {
  await page.goto(`./?t=${t}&cam=${cam}&still=1&layers=${layers}`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  if (layers.includes("stars")) await expect(canvas).toHaveAttribute("data-stars", STAR_COUNT, { timeout: 10_000 });
  if (layers.includes("orbits")) await expect(canvas).toHaveAttribute("data-orbits", "9", { timeout: 10_000 });
  if (layers.includes("milkyway")) await expect(canvas).toHaveAttribute("data-milkyway", "1", { timeout: 10_000 });
  if (layers.includes("spaceweather"))
    await expect(canvas).toHaveAttribute("data-space-weather", /^[1-9]/, { timeout: 10_000 });
  await page.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
      ),
  );
  // VN-INF-026: the emptiness meter lies over the view and is not part of it (the CSP blocks screenshot's style option)
  const meter = page.locator("[data-emptiness]");
  await expect(meter).toBeAttached();
  await meter.evaluate((el: HTMLElement) => (el.style.visibility = "hidden"));
  return page.screenshot({
    mask: [
      page.locator("header"),
      page.locator("aside"),
      page.locator("footer"),
      page.getByRole("figure", { name: "Scale" }),
    ],
  });
}

const deg = (rad: number) => (rad * 180) / Math.PI;

/** cam= for a camera 1e6 km from Earth looking along galactic (l, b): the eye sits opposite that direction. */
function lookingAtGalactic(l: number, b: number): string {
  const s = sceneFromEcliptic(
    eclipticFromEquatorial(equatorialFromGalactic(unitFromLonLatDeg(l, b))),
    new Float64Array(3),
  );
  const a = directionAngles(-s[0]!, -s[1]!, -s[2]!, new Float64Array(2));
  return `399,1e6,${deg(a[0]!)},${deg(a[1]!)}`;
}

/**
 * Mean Rec. 709 luminance (0..255) of the middle 300 x 300 pixels of a screenshot, decoded in a blank page (the
 * app's content security policy keeps data: images out of its own).
 */
async function centreLuminance(page: Page, png: Buffer): Promise<number> {
  const blank = await page.context().newPage();
  const lum = await blank.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(Math.floor(c.width / 2) - 150, Math.floor(c.height / 2) - 150, 300, 300).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    return s / (d.length / 4);
  }, png.toString("base64"));
  await blank.close();
  return lum;
}

test.describe("visual baselines", () => {
  test("T-157 (D-029) VN-UI-001: the light theme changes the chrome only; the view is the same dark sky", async ({
    page,
  }) => {
    const cam = "399,1.2e6,30,25";
    const dark = await shot(page, cam, "stars,orbits");
    await page.addInitScript(() =>
      localStorage.setItem("vastness.prefs", JSON.stringify({ welcomed: true, theme: "light" })),
    );
    const light = await shot(page, cam, "stars,orbits");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(page.getByTestId("sky")).toHaveCSS("background-color", "rgb(5, 7, 13)");
    await expect(page.getByTestId("labels").getByText("Earth", { exact: true })).toHaveCSS(
      "color",
      "rgb(230, 233, 240)",
    );
    expect(light.equals(dark)).toBe(true);
  });

  for (const p of PRESETS) {
    test(`VN-SCN-007: preset ${p.id} with the stars`, async ({ page }) => {
      const c = presetCamera(p.id);
      const cam = `${c.target},${c.distanceKm},${deg(c.azimuth)},${deg(c.elevation)}`;
      expect(await shot(page, cam, "bodies,orbits,markers,stars")).toMatchSnapshot(`preset-${p.id}.png`, {
        maxDiffPixelRatio: 0.002,
      });
    });
  }

  test("VN-SCN-005: the Sun up close, an emissive disc in its glow", async ({ page }) => {
    expect(await shot(page, "10,1.2e7,0,15", "bodies,stars")).toMatchSnapshot("sun.png", { maxDiffPixelRatio: 0.002 });
  });

  // At Saturn's northern summer solstice the rings are open to the Sun (26.7 degrees); in 2026 they are near edge-on.
  // T-099 (VN-SCN-010, D-003): Saturn's shadow darkens the ring arc behind it, and the rings shade Saturn.
  test("VN-SCN-006, VN-SCN-005: Saturn and its rings at the 2017 solstice, lit only by the Sun", async ({ page }) => {
    expect(await shot(page, "699,7e5,200,40", "bodies,stars", "2017-05-24T00:00:00Z")).toMatchSnapshot("saturn.png", {
      maxDiffPixelRatio: 0.002,
    });
  });

  // T-099 (VN-SCN-010): eclipse shadows, analytic umbra and penumbra (src/core/shadow.ts).
  // Both cameras look from the Sun's side (azimuth from the ephemeris), so an unshadowed body would be fully lit.
  test("VN-SCN-010: the 2025-03-14 total lunar eclipse: the Moon in Earth's umbra", async ({ page }) => {
    expect(await shot(page, "301,2e4,84,10", "bodies,stars", "2025-03-14T06:58:43Z")).toMatchSnapshot(
      "lunar-eclipse-2025.png",
      { maxDiffPixelRatio: 0.002 },
    );
  });

  test("VN-SCN-010: the 2024-04-08 total solar eclipse: the Moon's shadow on Earth", async ({ page }) => {
    expect(await shot(page, "399,3e4,109,15", "bodies,stars", "2024-04-08T18:17:16Z")).toMatchSnapshot(
      "solar-eclipse-2024.png",
      { maxDiffPixelRatio: 0.002 },
    );
  });

  // T-101 (VN-EXT-005): the 2024-05-10 Gannon storm from above the ecliptic: the May 8-9 CMEs from AR 13664 as
  // shells on their DONKI directions, coloured by speed class, opacity from CDAW mass; arrival rings at Earth.
  test("VN-EXT-005: the 2024-05-10 Gannon storm, CME shells reaching Earth", async ({ page }) => {
    expect(
      await shot(page, "10,4e8,0,60", "bodies,orbits,markers,spaceweather", "2024-05-10T12:00:00Z"),
    ).toMatchSnapshot("gannon-storm-2024.png", { maxDiffPixelRatio: 0.002 });
  });

  // T-200 (VN-SCN-007): the Milky Way image on the sky. In June the Sun is on the far side of the sky from the
  // Galactic Centre, so neither view has it in the frame.
  test("VN-SCN-007: the Milky Way image is bright towards the Galactic Centre and dark towards the galactic pole", async ({
    page,
  }) => {
    const june = "2026-06-21T00:00:00Z";
    const centre = await shot(page, lookingAtGalactic(0, 0), "milkyway", june);
    expect(centre).toMatchSnapshot("milkyway-centre.png", { maxDiffPixelRatio: 0.002 });
    const pole = await shot(page, lookingAtGalactic(0, 90), "milkyway", june);
    const [c, p] = [await centreLuminance(page, centre), await centreLuminance(page, pole)];
    expect(c).toBeGreaterThan(20);
    expect(c).toBeGreaterThan(4 * p);
  });

  test("VN-SCN-007: the Milky Way is a layer, off by default, dimmed by its slider", async ({ page }) => {
    const cam = lookingAtGalactic(0, 0);
    const june = "2026-06-21T00:00:00Z";
    const masked = { mask: [page.locator("header"), page.locator("aside"), page.locator("footer")] };
    // off by default: the empty sky (the page background)
    await page.goto(`./?t=${june}&cam=${cam}&still=1`);
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect((await openLayers(page)).getByRole("checkbox", { name: "Milky Way" })).not.toBeChecked();
    await page.keyboard.press("Escape");
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Milky Way" });
    await box.check();
    await page.keyboard.press("Escape");
    await expect(page.locator("canvas")).toHaveAttribute("data-milkyway", "1", { timeout: 10_000 });
    // with the layer on, only the image (not the default layers) at full and at no brightness
    const full = await centreLuminance(page, await shot(page, cam, "milkyway", june));
    // callouts with nothing selected draw nothing: the empty sky
    const empty = await centreLuminance(page, await shot(page, cam, "callouts", june));
    await page.goto(`./?t=${june}&cam=${cam}&still=1&layers=milkyway`);
    await expect(page.locator("canvas")).toHaveAttribute("data-milkyway", "1", { timeout: 20_000 });
    await (await openLayers(page, "Sky and quality")).getByRole("slider", { name: "Milky Way brightness" }).fill("0");
    await page.keyboard.press("Escape");
    await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
    const off = await centreLuminance(page, await page.screenshot(masked));
    expect(full).toBeGreaterThan(empty + 15);
    expect(Math.abs(off - empty)).toBeLessThan(0.5);
  });

  test("VN-SCN-007: the stars layer can be turned off from the Layers popover", async ({ page }) => {
    await page.goto(`./?t=${T}&cam=10,1.2e7,0,15&still=1&layers=bodies,stars`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-stars", STAR_COUNT, { timeout: 20_000 });
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Stars" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(box).not.toBeChecked();
    await expect(
      (await openLayers(page, "Sky and quality")).getByRole("slider", { name: "Star brightness" }),
    ).toBeVisible();
  });
});
