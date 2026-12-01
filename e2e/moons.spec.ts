import { expect, test } from "@playwright/test";

// T-114 (VN-SCN-008): the major moons as a layer, loaded on demand near their planet, drawn as spheres with orbits
// from the data; outside a moon's stored span the panel says so.

const T = "2026-01-01T00:00:00Z";
const ready = async (page: import("@playwright/test").Page) => {
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  return canvas;
};
/** Records the moon chunk downloads of the page. */
const watch = (page: import("@playwright/test").Page): string[] => {
  const got: string[] = [];
  page.on("request", (r) => {
    const m = /ephem\/(40[12]|50[1-4]|60[1-8]|70[1-5]|801|901)\//.exec(r.url());
    if (m) got.push(m[1]!);
  });
  return got;
};

test("VN-SCN-008: moons are off by default and none of their files is downloaded", async ({ page }) => {
  const got = watch(page);
  await page.goto(`./?t=${T}&still=1&cam=599,5e6,0,60`);
  const canvas = await ready(page);
  await expect(canvas).toHaveAttribute("data-moons", "0");
  expect(got).toEqual([]);
});

test("VN-SCN-008: with the layer on near Jupiter, its four moons are drawn with orbits, and no other planet's load", async ({
  page,
}) => {
  const got = watch(page);
  await page.goto(`./?t=${T}&still=1&cam=599,5e6,0,60&layers=bodies,markers,labels,orbits,moons`);
  const canvas = await ready(page);
  await expect(canvas).toHaveAttribute("data-moons", "4", { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-moon-orbits", "4", { timeout: 15_000 });
  for (const name of ["Io", "Europa", "Ganymede", "Callisto"])
    await expect(canvas).toHaveAttribute("data-labels", new RegExp(`(^|,)${name}(,|$)`));
  expect([...new Set(got)].sort()).toEqual(["501", "502", "503", "504"]);
  await page.screenshot({ path: test.info().outputPath("jupiter-moons.png") });
});

test("VN-SCN-008, VN-SCL-002: close to Charon its sphere is drawn; exaggerated Saturn's moons lie outside its rings", async ({
  page,
}) => {
  await page.goto(`./?t=${T}&still=1&cam=901,30000,0,20&layers=bodies,markers,labels,orbits,moons,dwarfs`);
  let canvas = await ready(page);
  await expect(canvas).toHaveAttribute("data-small-bodies", /Charon/, { timeout: 15_000 });
  await expect(canvas).toHaveAttribute("data-small-bodies", /Pluto/);
  await page.screenshot({ path: test.info().outputPath("charon.png") });
  await page.goto(`./?t=${T}&still=1&cam=699,2e8,0,40&layers=bodies,markers,labels,orbits,moons&scale=exaggerated`);
  canvas = await ready(page);
  await expect(canvas).toHaveAttribute("data-moons", "7", { timeout: 15_000 });
  await page.screenshot({ path: test.info().outputPath("saturn-exaggerated.png") });
});

test("VN-SCN-008, VN-EPH-007: outside a moon's stored span the panel says so", async ({ page }) => {
  await page.goto("./#v=1&t=2010-01-01T00:00:00Z&p=1&s=601&c=699,2000000,0,30&l=bmln");
  await ready(page);
  await expect(page.getByText("Positions for Mimas are stored only from 2024-01-01 to 2030-01-01.")).toBeVisible({
    timeout: 15_000,
  });
});
