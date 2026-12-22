import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-101, T-102 (VN-EXT-005..007): the space weather layer. Off by default (its data is not even fetched); on, at the
// 2024-05-10 Gannon storm, CME shells fly, arrivals ring Earth, and the panel gives each value with its source.

const GANNON = "2024-05-10T12:00:00Z";

test("VN-EXT-005: off by default: no space weather drawn and no data fetched", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("spaceweather/")) asked.push(r.url());
  });
  await page.goto(`./?t=${GANNON}&still=1`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-space-weather", "");
  expect(asked).toEqual([]);
  await expect(page.getByRole("region", { name: "Space weather" })).toHaveCount(0);
});

test("VN-EXT-005, VN-EXT-006: the Gannon storm: CMEs in flight with mass from CDAW, arrivals at Earth", async ({
  page,
}) => {
  await page.goto(`./?t=${GANNON}&cam=10,4e8,0,60&still=1&layers=bodies,markers,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  // cmes,flares,arrivals: several CMEs in flight and at least one arrival ring
  await expect(canvas).toHaveAttribute("data-space-weather", /^([3-9]|1\d|2[0-4]),\d+,[1-9]\d*$/, { timeout: 10_000 });
  const panel = page.getByTestId("space-weather");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("cme").first()).toContainText("km/s");
  await expect(panel).toContainText("CDAW");
  await expect(panel.getByTestId("arrivals")).toContainText("Earth");
  await expect(panel).toContainText("Solar wind at L1");
  // May 2024 is outside the day of SWPC measurements the build holds: the panel says so
  await expect(panel.getByTestId("no-wind")).toContainText("NOAA SWPC");
});

test("VN-EXT-022: CME clouds, the Parker-spiral wind at a typical speed, one draw each, within the budget", async ({
  page,
}) => {
  // the Gannon storm's 24 clouds plus a screenshot: slow under SwiftShader on CI runners
  test.setTimeout(60_000);
  await page.goto(`./?t=${GANNON}&cam=10,4e8,0,60&still=1&layers=bodies,markers,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-space-weather", /^([3-9]|1\d|2[0-4]),/, { timeout: 10_000 });
  // May 2024 has no SWPC measurement in the build: the wind is drawn at the typical 400 km/s and says so
  await expect(canvas).toHaveAttribute("data-solar-wind", "400,typical");
  await expect(page.getByTestId("no-wind")).toContainText("400 km/s");
  await page.screenshot({ path: test.info().outputPath("storm-clouds.png") });
  const draws = Number(await canvas.getAttribute("data-draw-calls"));
  console.log("gannon storm draws:", draws, await canvas.getAttribute("data-quality"));
  // VN-PRF-002: 24 CME shells were 24 draws; the clouds and the wind are one each
  expect(draws).toBeLessThanOrEqual(64);
});

test("VN-EXT-022: within SWPC's measured day, the wind runs at the L1 speed", async ({ page }) => {
  await page.goto(`./?t=2026-11-27T02:30:00Z&cam=10,4e8,0,60&still=1&layers=bodies,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-solar-wind", /^28\d,L1$/, { timeout: 10_000 });
});

test("VN-EXT-005: the storm's measured shock and observed Kp 9 the next day", async ({ page }) => {
  await page.goto(`./?t=2024-05-11T01:00:00Z&still=1&layers=bodies,spaceweather`);
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(page.getByTestId("storm")).toContainText("Kp 9");
});

test("VN-EXT-005: the layer switch turns it on and a link keeps it", async ({ page }) => {
  await page.goto(`./?t=${GANNON}&still=1`);
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await (await openLayers(page)).getByLabel(/Space weather/).check();
  await expect(page.getByTestId("space-weather")).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => page.evaluate(() => location.hash)).toMatch(/l=[a-z]*w/);
});

test("VN-EXT-009: up close, the Sun wears the nearest SDO image and the panel names its date", async ({ page }) => {
  await page.goto(`./?t=${GANNON}&cam=10,1.2e7,0,15&still=1&layers=bodies,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  // the storm's eruption image, 2024-05-09 09:24 (data/sun.json)
  await expect(canvas).toHaveAttribute("data-sun-image", /^2024-05-09T09:2\d:\d\dZ$/, { timeout: 15_000 });
  await expect(page.getByTestId("sun-image")).toContainText("2024-05-09");
});

/**
 * Standard deviation of luminance (0..255) over the middle of the screen, where the Sun's disc sits. Decoded in a
 * blank page: the app's CSP (img-src, connect-src 'self') refuses data: URLs.
 */
async function discSpread(browser: import("@playwright/test").Browser, pngs: Buffer[]): Promise<number[]> {
  // one blank page for all the shots: a new page per shot cost a slow runner its last minute (s83)
  const blank = await browser.newPage();
  const v = await blank.evaluate(
    async (all) => {
      const out: number[] = [];
      for (const b64 of all) {
        const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
        const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
        c.drawImage(img, 0, 0);
        const r = Math.min(img.width, img.height) * 0.06;
        const d = c.getImageData(img.width / 2 - r, img.height / 2 - r, 2 * r, 2 * r).data;
        let n = 0;
        let s = 0;
        let s2 = 0;
        for (let k = 0; k < d.length; k += 4) {
          const l = 0.2126 * d[k]! + 0.7152 * d[k + 1]! + 0.0722 * d[k + 2]!;
          s += l;
          s2 += l * l;
          n++;
        }
        out.push(Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)));
      }
      return out;
    },
    pngs.map((p) => p.toString("base64")),
  );
  await blank.close();
  return v;
}

test("VN-EXT-009: the image stays on the hemisphere it shows; the far side wears its companion image (T-160, D-031, D-033)", async ({
  page,
  browser,
}) => {
  // four views, each waiting for its scene and the image pair (CI runners took over 90 s, s69)
  test.setTimeout(360_000);
  const canvas = page.locator("canvas");
  const face: number[] = [];
  const spread: number[] = [];
  const shots: Buffer[] = [];
  for (const az of [0, 90, 180, 270]) {
    await page.goto(`./?t=${GANNON}&cam=10,1.2e7,${az},0&still=1&layers=bodies,spaceweather`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-sun-face", /^-?\d/, { timeout: 15_000 });
    // T-204: the far-side companion, half a rotation after the eruption image of 2024-05-09
    await expect(canvas).toHaveAttribute("data-sun-back", /^2024-05-2\d/, { timeout: 15_000 });
    face.push(Number(await canvas.getAttribute("data-sun-face")));
    shots.push(await page.screenshot({ path: `test-results/sun-az${az}.png` }));
  }
  // decoded after the loop: a second page in the context would send the app's page to the background
  spread.push(...(await discSpread(browser, shots)));
  // D-033: from every side the disc shows structure, not one flat colour (luminance spread inside the disc)
  for (const s of spread) expect(s).toBeGreaterThan(6);
  // a disc that faces the camera would read 1 from every side
  expect(Math.max(...face)).toBeGreaterThan(0.6);
  expect(Math.min(...face)).toBeLessThan(-0.6);
  expect(Math.abs(face[0]! + face[2]!)).toBeLessThanOrEqual(0.2);
  expect(Math.abs(face[1]! + face[3]!)).toBeLessThanOrEqual(0.2);
});

test("VN-EXT-033: the Sun in visible light: the switch loads the HMI continuum image of the same date", async ({
  page,
}) => {
  await page.goto(`./?t=${GANNON}&cam=10,4e6,0,15&still=1&layers=bodies,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-sun-view", "euv", { timeout: 15_000 });
  await page.getByTestId("sun-view").getByLabel("Visible light").check();
  await expect(canvas).toHaveAttribute("data-sun-view", "visible", { timeout: 15_000 });
  // HMI's frame nearest the storm's eruption, 2024-05-09 09:23:50 (data/sun.json visible)
  await expect(canvas).toHaveAttribute("data-sun-image", /^2024-05-09T09:2\d:\d\dZ$/);
  await expect(page.getByTestId("sun-image")).toContainText("HMI continuum");
  await page.screenshot({ path: "test-results/sun-visible.png" });
  await page.getByTestId("sun-view").getByLabel("Extreme ultraviolet").check();
  await expect(canvas).toHaveAttribute("data-sun-view", "euv", { timeout: 15_000 });
});

test("VN-EXT-009: from far away the image is not fetched", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/sun/")) asked.push(r.url());
  });
  await page.goto(`./?t=${GANNON}&cam=10,4e8,0,60&still=1&layers=bodies,spaceweather`);
  await expect(page.locator("canvas")).toHaveAttribute("data-space-weather", /^[1-9]/, { timeout: 20_000 });
  await expect(page.locator("canvas")).toHaveAttribute("data-sun-image", "");
  expect(asked).toEqual([]);
});

test("VN-EXT-018: the OVATION aurora ovals on Earth within the span SWPC served, and not outside it", async ({
  page,
}) => {
  test.slow(); // two full pages close to Earth in SwiftShader; 48 s to over 60 s on a CI runner (D-048)
  // public/spaceweather/ovation.json: observed 2026-12-03T13:00Z, forecast 2026-12-03T14:14Z
  await page.goto(`./?t=2026-12-03T13:30:00Z&cam=399,3e4,0,70&still=1&layers=bodies,textures,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-aurora", "2026-12-03T14:14Z", { timeout: 10_000 });
  await expect(canvas).toHaveAttribute("data-surfaces", /399/, { timeout: 15_000 });
  await page.screenshot({ path: "test-results/aurora.png" });
  await page.goto(`./?t=${GANNON}&cam=399,3e4,0,70&still=1&layers=bodies,spaceweather`);
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-space-weather", /,/, { timeout: 10_000 });
  await expect(canvas).not.toHaveAttribute("data-aurora", /./);
});

// T-162 (VN-EXT-033): before HMI (2010) the visible Sun is drawn from NOAA SWPC's region summary of the day
const HALLOWEEN = "2003-10-28T06:00:00Z";

test("VN-EXT-033: with no HMI image near the date, the day's NOAA region summary on a limb-darkened disc and the sunspot number", async ({
  page,
}) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("spaceweather/srs/")) asked.push(r.url().replace(/^.*spaceweather\/srs\//, ""));
  });
  await page.goto(`./?t=${HALLOWEEN}&cam=10,4e6,0,15&still=1&layers=bodies,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  // the daily sunspot number of 2003-10-28 (SESC, 2003_DSD.txt)
  await expect(page.getByTestId("sunspot-number")).toContainText("Sunspot number 230 on 2003-10-28");
  await expect(page.getByTestId("sunspot-number")).toContainText("NOAA SWPC");
  await expect(canvas).toHaveAttribute("data-sun-view", "euv", { timeout: 15_000 });
  await page.getByTestId("sun-view").getByLabel("Visible light").check();
  await expect(canvas).toHaveAttribute("data-sun-source", "srs", { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-sun-view", "visible");
  await expect(canvas).toHaveAttribute("data-sun-image", "2003-10-28T00:00:00Z");
  const note = page.getByTestId("sun-image");
  await expect(note).toContainText("solar region summary for 2003-10-28");
  // 0486 S16E18, 2180 millionths, 74 spots (20031028SRS.txt)
  await expect(page.getByTestId("srs-regions").getByRole("listitem")).toHaveCount(8);
  await expect(page.getByTestId("srs-regions")).toContainText(
    "Region 0486 at S16E18: 2180 millionths of the hemisphere, 74 spots",
  );
  await page.screenshot({ path: "test-results/sun-srs.png" });
  // only the year shown was fetched
  expect([...new Set(asked)]).toEqual(["2003.json"]);
  // back in the HMI era the image is used again
  await page.goto(`./?t=2024-05-10T12:00:00Z&cam=10,4e6,0,15&still=1&layers=bodies,spaceweather`);
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.getByTestId("sun-view").getByLabel("Visible light").check();
  await expect(canvas).toHaveAttribute("data-sun-source", "image", { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-sun-image", /^2024-05-09T09:2\d:\d\dZ$/);
});

test("VN-EXT-035: in 2012 the far side is STEREO-A and B of the same moment, in the SDO image's colours", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const canvas = page.locator("canvas");
  const shots: { face: number; png: Buffer }[] = [];
  for (const az of [0, 180]) {
    await page.goto(`./?t=2012-01-01T00:00:12Z&cam=10,1.2e7,${az},0&still=1&layers=bodies,spaceweather`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-sun-image", /^2012-01-01T00:00:12Z$/, { timeout: 15_000 });
    await expect(canvas).toHaveAttribute("data-sun-far", "stereo", { timeout: 15_000 });
    await expect(canvas).toHaveAttribute("data-sun-back", /^2012-01-01T00:14:00Z$/);
    await expect(page.getByTestId("sun-image")).toContainText("STEREO-A and STEREO-B");
    const png = await page.screenshot({ path: test.info().outputPath(`sun-stereo-az${az}.png`) });
    shots.push({ face: Number(await canvas.getAttribute("data-sun-face")), png });
  }
  // the view whose camera looks at the hemisphere SDO did not see
  const far = shots.reduce((a, b) => (b.face < a.face ? b : a));
  expect(far.face).toBeLessThan(-0.6);
  const [spread] = await discSpread(browser, [far.png]);
  expect(spread).toBeGreaterThan(6);
  const blank = await browser.newPage();
  const [r, , b] = await blank.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
    c.drawImage(img, 0, 0);
    const h = Math.min(img.width, img.height) * 0.06;
    const d = c.getImageData(img.width / 2 - h, img.height / 2 - h, 2 * h, 2 * h).data;
    const m = [0, 0, 0];
    for (let k = 0; k < d.length; k += 4) for (let i = 0; i < 3; i++) m[i]! += d[k + i]!;
    return m.map((v) => v / (d.length / 4));
  }, far.png.toString("base64"));
  await blank.close();
  // AIA 171 gold, not EUVI blue
  expect(r).toBeGreaterThan(b! + 20);
});

test("VN-SCN-020: Earth's magnetopause and bow shock from the measured L1 wind, the Van Allen belts, Jupiter's magnetosphere", async ({
  page,
}) => {
  // public/spaceweather/swpc.json, hour 2026-11-27T02:00Z: 1.82 cm^-3, 287.8 km/s, Bz -0.02 nT: Dp 0.25 nPa, r0 14.0
  await page.goto(`./?t=2026-11-27T02:30:00Z&cam=399,6e5,30,25&still=1&layers=bodies,spaceweather`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-magnetopause", /^14\.0,\d+\.\d,belts$/, { timeout: 10_000 });
  await page.screenshot({ path: "test-results/magnetosphere.png" });
  // outside SWPC's span: no measured wind, so no magnetopause; the belts stay
  await page.goto(`./?t=2024-05-10T12:00:00Z&cam=399,6e5,30,25&still=1&layers=bodies,spaceweather`);
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-magnetopause", "belts", { timeout: 10_000 });
  await page.goto(`./?t=2026-11-27T02:30:00Z&cam=599,3e7,30,25&still=1&layers=bodies,spaceweather`);
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-jupiter-magnetopause", "45-100", { timeout: 10_000 });
  await page.screenshot({ path: "test-results/magnetosphere-jupiter.png" });
});
