import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-105 (VN-EXT-010, VN-PRF-002): the small-body cloud: off by default and not downloaded; on, one draw call more, the
// tier's count, and a note that it is not Horizons data.

const VIEW = "./?t=2026-06-09T00:00:00Z&still=1&cam=10,1.6e9,30,50&layers=bodies,markers,labels,orbits";

test("VN-EXT-010, VN-PRF-002: the asteroid belt is one draw call, labelled, and loads only when switched on", async ({
  page,
}) => {
  const got: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("smallbodies/")) got.push(r.url());
  });
  await page.goto(VIEW);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-orbits", "9", { timeout: 20_000 });
  await expect(canvas).toHaveAttribute("data-small-body-count", "0");
  expect(got).toEqual([]);
  const calls = async () => Number(await canvas.getAttribute("data-draw-calls"));
  const before = await calls();
  await (await openLayers(page)).getByRole("checkbox", { name: /Asteroids/ }).check();
  await expect(canvas).toHaveAttribute("data-small-body-count", "50000", { timeout: 20_000 });
  await expect.poll(calls).toBe(before + 1);
  await expect(page.getByRole("note", { name: "Small bodies" })).toContainText("not Horizons positions");
  await page.screenshot({ path: test.info().outputPath("belt.png") });
  await page.evaluate(() => localStorage.setItem("vastness.prefs", JSON.stringify({ quality: "low", welcomed: true })));
  await page.goto(`${VIEW},smallbodies`);
  await expect(canvas).toHaveAttribute("data-small-body-count", "5000", { timeout: 20_000 });
});
