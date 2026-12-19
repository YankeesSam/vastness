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

// T-266 (VN-EXT-037): the outer planets wear Hubble OPAL's map of the year shown, the nearest year's otherwise.
test("VN-EXT-037: Jupiter shows OPAL's map of the year, the nearest year's in one OPAL missed; Neptune too", async ({
  page,
}) => {
  await page.goto("./?t=2016-07-04T12:00:00Z&cam=599,3e5,180,10&still=1&layers=bodies,textures");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-opal", "599:2016", { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("jupiter-opal-2016.png") });

  await page.goto("./?t=2023-03-01T12:00:00Z&cam=599,3e5,180,10&still=1&layers=bodies,textures");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-opal", "599:2022", { timeout: 20_000 });

  await page.goto("./?t=1989-08-25T12:00:00Z&cam=899,1e5,180,10&still=1&layers=bodies,textures");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-opal", "899:2015", { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: test.info().outputPath("neptune-opal-1989.png") });

  await page.goto("./?t=2026-01-01T00:00:00Z&cam=10,1.2e9,30,25&still=1&layers=bodies,textures");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.waitForTimeout(1000);
  await expect(canvas).toHaveAttribute("data-opal", "");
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

// T-257 (VN-SCN-018): Earth's city lights on its night side, and the limb glow of Earth, Venus, Mars and Titan.

/** Pixels in the box [x0, x1) x [y0, y1) of a screenshot that pass `test` (decoded in the page; no fetch). */
async function countPixels(
  page: import("@playwright/test").Page,
  png: Buffer,
  box: [number, number, number, number],
  kind: "warm" | "orange",
): Promise<number> {
  return page.evaluate(
    async ([b64, [x0, y0, x1, y1], k]) => {
      const raw = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const img = await createImageBitmap(new Blob([raw], { type: "image/png" }));
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i]!, d[i + 1]!, d[i + 2]!];
        if (k === "warm" ? r > 120 && g > 90 && r >= b : r > 90 && r > b + 50 && g > b) n++;
      }
      return n;
    },
    [png.toString("base64"), box, kind] as const,
  );
}

test("VN-SCN-018: Earth's night side shows city lights with the surface maps on, none with them off", async ({
  page,
}) => {
  // midnight UTC: Europe, Africa and South America in the night facing the camera, the Sun behind Earth
  const view = "./?t=2026-06-21T00:00:00Z&cam=399,2.5e4,0,20&still=1";
  await page.goto(`${view}&layers=bodies,textures`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-night-lights", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-limbs", /(^|,)Earth(,|$)/);
  await page.waitForTimeout(500);
  const disc: [number, number, number, number] = [560, 180, 1000, 620];
  const lit = await countPixels(
    page,
    await page.screenshot({ path: test.info().outputPath("earth-night.png") }),
    disc,
    "warm",
  );
  expect(lit).toBeGreaterThan(150);

  await page.goto(`${view}&layers=bodies`);
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.waitForTimeout(500);
  await expect(canvas).toHaveAttribute("data-night-lights", "");
  expect(await countPixels(page, await page.screenshot(), disc, "warm")).toBeLessThan(10);
});

test("VN-SCN-018: Titan seen from its night side is ringed by its sunlit orange haze; far off no limb is drawn", async ({
  page,
}) => {
  await page.goto("./?t=2026-06-21T00:00:00Z&cam=606,1e4,90,10&still=1&layers=bodies,moons");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-limbs", "Titan", { timeout: 15_000 });
  await page.waitForTimeout(500);
  const shot = await page.screenshot({ path: test.info().outputPath("titan-limb.png") });
  expect(await countPixels(page, shot, [480, 100, 1080, 700], "orange")).toBeGreaterThan(2000);

  await page.goto("./?t=2026-01-01T00:00:00Z&cam=10,1.2e9,30,25&still=1&layers=bodies,textures");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.waitForTimeout(500);
  await expect(canvas).toHaveAttribute("data-limbs", "");
});
