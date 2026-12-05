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
  // within SWPC's measured day, the wind runs at the L1 speed
  await page.goto(`./?t=2026-11-27T02:30:00Z&cam=10,4e8,0,60&still=1&layers=bodies,spaceweather`);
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

test("VN-EXT-009: the image stays on the hemisphere it shows; from the far side the Sun is plain (T-160, D-031)", async ({
  page,
}) => {
  const canvas = page.locator("canvas");
  const face: number[] = [];
  for (const az of [0, 90, 180, 270]) {
    await page.goto(`./?t=${GANNON}&cam=10,1.2e7,${az},0&still=1&layers=bodies,spaceweather`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-sun-face", /^-?\d/, { timeout: 15_000 });
    face.push(Number(await canvas.getAttribute("data-sun-face")));
    await page.screenshot({ path: `test-results/sun-az${az}.png` });
  }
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
