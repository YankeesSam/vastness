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
