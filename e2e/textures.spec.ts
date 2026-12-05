import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-062 (VN-SCN-006, VN-PRF-002) and T-098 (VN-SCN-009): surface maps load only for bodies drawn large, turned by
// their rotation models; with the layer off, bodies stay plain spheres.

test.describe("surface textures", () => {
  test("VN-SCN-006: close to Earth its map loads; the whole system loads none", async ({ page }) => {
    await page.goto("./?t=2026-06-21T12:00:00Z&cam=399,3e4,180,10&still=1&layers=bodies,textures");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-surfaces", /(^|,)399(,|$)/, { timeout: 15_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath("earth-textured.png") });

    await page.goto("./?t=2026-01-01T00:00:00Z&cam=10,1.2e9,30,25&still=1&layers=bodies,textures");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.waitForTimeout(1000);
    await expect(canvas).toHaveAttribute("data-surfaces", "");
  });

  test("VN-SCN-006: with the layer off the bodies are plain spheres", async ({ page }) => {
    await page.goto("./?t=2026-06-21T12:00:00Z&cam=399,3e4,0,10&still=1&layers=bodies");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.waitForTimeout(1000);
    await expect(canvas).toHaveAttribute("data-surfaces", "");
  });

  test("VN-SCN-006: the Layers switch turns the maps on and off", async ({ page }) => {
    await page.goto("./?t=2026-06-21T12:00:00Z&cam=499,2e4,0,10&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-surfaces", /499/, { timeout: 15_000 });
    await page.screenshot({ path: test.info().outputPath("mars-textured.png") });
    const layers = await openLayers(page);
    await layers.getByRole("checkbox", { name: "Surface textures" }).uncheck();
    await expect(canvas).toHaveAttribute("data-surfaces", "");
  });
});

test("VN-SCN-006, T-111: the Topography layer drapes elevation colours on Mars with a legend, and lets the photo map go", async ({
  page,
}) => {
  await page.goto("./?t=2026-06-21T12:00:00Z&cam=499,1.2e4,-60,10&still=1");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-surfaces", /499/, { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-topography", "");
  const layers = await openLayers(page);
  await layers.getByRole("checkbox", { name: /^Topography/ }).check();
  await expect(canvas).toHaveAttribute("data-topography", "499", { timeout: 15_000 });
  await expect(canvas).not.toHaveAttribute("data-surfaces", /499/);
  await expect(page.getByRole("note", { name: "Elevation colours" })).toContainText("Mars: height above the areoid");
  await layers.getByRole("checkbox", { name: "Surface names" }).check();
  await expect(canvas).toHaveAttribute("data-names", /Mons|Planitia|Terra|Vallis|Valles/, { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("mars-topography.png") });
});

test("VN-EXT-016, T-118: Earth shows the GIBS true-colour day nearest the time, and the base map far from any", async ({
  page,
}) => {
  await page.goto("./?t=2024-05-10T20:00:00Z&cam=399,3e4,180,10&still=1&layers=bodies,textures");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-earth-day", "2024-05-10", { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("earth-gibs-2024-05-10.png") });

  await page.goto("./?t=2000-01-01T12:00:00Z&cam=399,3e4,180,10&still=1&layers=bodies,textures");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-surfaces", /(^|,)399(,|$)/, { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-earth-day", "");
});

// T-126 (VN-EXT-023): a large moon wears its map once drawn large, turned by its IAU model; far away it holds none.
test("VN-EXT-023: close to Io its map loads; from Jupiter's distance none does", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2026-06-21T12:00:00Z&cam=501,8000,0,10&still=1&layers=bodies,textures,moons");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-moon-maps", /(^|,)501(,|$)/, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("io-textured.png") });

  await page.goto("./?t=2026-01-01T00:00:00Z&cam=10,1.2e9,30,25&still=1&layers=bodies,textures,moons");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  await expect(canvas).toHaveAttribute("data-moon-maps", "");
  expect(errors).toEqual([]);
});

// T-164, T-167 (VN-EXT-023): Pluto, Charon, Ceres, Triton and Miranda wear their New Horizons and Dawn maps once drawn large.
for (const [name, id, km, layers, t = "2015-07-14T12:00:00Z", lat = 10] of [
  ["Pluto", 999, 6000, "bodies,textures,moons,dwarfs"],
  ["Charon", 901, 3000, "bodies,textures,moons,dwarfs"],
  ["Ceres", 20000001, 2500, "bodies,textures,dwarfs"],
  // T-167: Voyager 2's Triton and Uranian moons
  // (the Uranian and Neptunian moons are stored over the years around the build; seen from the south Voyager imaged)
  ["Triton", 801, 4000, "bodies,textures,moons", "2026-06-01T00:00:00Z", -50],
  ["Miranda", 705, 800, "bodies,textures,moons", "2026-06-01T00:00:00Z", -50],
] as const) {
  test(`VN-EXT-023: close to ${name} its map loads`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`./?t=${t}&cam=${id},${km},0,${lat}&still=1&layers=${layers}`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-moon-maps", new RegExp(`(^|,)${id}(,|$)`), { timeout: 15_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath(`${name.toLowerCase()}-textured.png`) });
    expect(errors).toEqual([]);
  });
}
