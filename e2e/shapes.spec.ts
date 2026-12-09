import { expect, test } from "@playwright/test";

// T-127 (VN-EXT-024): Phobos with its measured shape once drawn large; from Mars's distance it stays a dot or sphere.

test("VN-EXT-024: close to Phobos its measured shape replaces the sphere; far away no shape is held", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2026-06-21T12:00:00Z&cam=401,60,30,20&still=1&layers=bodies,moons");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-shapes", "401", { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("phobos-shape.png") });

  await page.goto("./?t=2026-06-21T12:00:00Z&cam=499,2e5,0,10&still=1&layers=bodies,moons");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  await expect(canvas).toHaveAttribute("data-shapes", "");
  expect(errors).toEqual([]);
});

// T-165 (VN-EXT-024): comet 67P's nucleus with its Rosetta shape, turned by its IAU model, once drawn large.
test("VN-EXT-024: close to comet 67P its measured nucleus replaces the sphere", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2014-09-01T00:00:00Z&cam=1000012,15,30,20&still=1&layers=bodies,comets");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-shapes", /(^|,)1000012(,|$)/, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("67p-shape.png") });
  expect(errors).toEqual([]);
});

// T-166 (VN-EXT-024): comet 9P/Tempel 1 with the Thomas et al. 2013 shape, turned by pck00011's IAU 2015 model.
test("VN-EXT-024: close to comet 9P/Tempel 1 its measured nucleus replaces the sphere", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2026-06-21T12:00:00Z&cam=1000093,30,30,20&still=1&layers=bodies,comets");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-shapes", /(^|,)1000093(,|$)/, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("tempel1-shape.png") });
  expect(errors).toEqual([]);
});

// T-136, T-168 (VN-EXT-024): Deimos and the small moons (Thomas, Stooke, Gaskell) with their measured shapes.
for (const [name, id, km] of [
  ["Deimos", 402, 40],
  ["Amalthea", 505, 600],
  ["Phoebe", 609, 700],
  ["Prometheus", 616, 300],
  ["Proteus", 808, 1300],
] as const) {
  test(`VN-EXT-024: close to ${name} its measured shape replaces the sphere`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`./?t=2026-06-21T12:00:00Z&cam=${id},${km},30,20&still=1&layers=bodies,moons`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-shapes", new RegExp(`(^|,)${id}(,|$)`), { timeout: 15_000 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: test.info().outputPath(`${name.toLowerCase()}-shape.png`) });
    expect(errors).toEqual([]);
  });
}

// T-185..T-188 (VN-EXT-024, VN-EXT-023): Vesta, with the Visited asteroids layer: the Dawn shape wears the HAMO map.
test("VN-EXT-024: close to Vesta its Dawn shape replaces the sphere and wears its map", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2011-09-01T00:00:00Z&cam=20000004,2000,180,10&still=1&layers=bodies,textures,asteroids");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-shapes", /(^|,)20000004(,|$)/, { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-moon-maps", /(^|,)20000004(,|$)/, { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("vesta-shape-map.png") });
  expect(errors).toEqual([]);
});
