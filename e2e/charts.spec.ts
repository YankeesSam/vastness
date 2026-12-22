import { expect, test } from "@playwright/test";

// T-229 (VN-INF-018): the speed and distance chart in the Info panel.

test.describe("Charts", () => {
  test("VN-INF-018: Voyager 2's speed and distance over its stored span; a click on the chart moves the time", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const T = "2026-01-01T00:00:00Z";
    await page.goto(`./?t=${T}&still=1#v=1&t=${T}&p=1&s=-32`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Chart speed and distance" }).click();
    const section = page.locator("[data-profile]");
    await expect(section).toHaveAttribute("data-profile", "ready", { timeout: 30_000 });
    const speed = page.getByRole("img", { name: "Voyager 2: speed around the Sun" });
    await expect(speed).toBeVisible();
    await expect(page.getByRole("list", { name: "Chart summary" })).toContainText(/Speed: least .* km\/s on 19\d\d/);
    await section.screenshot({ path: test.info().outputPath("chart-voyager2.png") });
    // the span runs 1977..2100: a click a tenth of the way along lands around 1989
    const box = (await speed.boundingBox())!;
    await speed.click({ position: { x: box.width * 0.1, y: box.height / 2 } });
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toMatch(/t=19(8[6-9]|9[0-2])-/);
    expect(errors).toEqual([]);
  });

  test("VN-INF-019: the solar cycle chart in the space weather panel, with the maxima, minima and strong storms", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    // a quiet day seen from afar: the chart is in the panel, and drawing a storm over a textured Earth in SwiftShader
    // took most of the test's time (D-048)
    await page.goto(`./?t=2026-01-01T00:00:00Z&cam=10,1e9,30,60&still=1&layers=bodies,spaceweather`);
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Chart the solar cycle" }).click();
    const section = page.locator("[data-cycle]");
    await expect(section).toHaveAttribute("data-cycle", "ready", { timeout: 30_000 });
    const summary = page.getByRole("list", { name: "Solar cycle summary" });
    await expect(summary).toContainText(/Smoothed maximum 2014-/);
    await expect(summary).toContainText(/Smoothed minimum 2019-/);
    await expect(summary.getByRole("button", { name: "2024-05-10" })).toBeVisible(); // the Gannon storm, Kp 9
    await section.screenshot({ path: test.info().outputPath("chart-solar-cycle.png") });
    await summary.getByRole("button", { name: /^2008-/ }).click();
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toMatch(/t=2008-/);
    expect(errors).toEqual([]);
  });

  test("VN-INF-020: the asteroid belt tab with the Kirkwood gaps while the small-body layer is on", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`./?t=2026-01-01T00:00:00Z&still=1&layers=bodies,smallbodies`);
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const panel = page.getByRole("region", { name: "Asteroid belt" });
    await expect(panel.locator("[data-belt]")).toHaveAttribute("data-belt", "ready", { timeout: 30_000 });
    await expect(panel.locator("[data-resonance]")).toHaveCount(5);
    await expect(panel.getByRole("list", { name: "Kirkwood gaps" })).toContainText("3:1 at 2.50 AU");
    await panel.screenshot({ path: test.info().outputPath("chart-kirkwood.png") });
    expect(errors).toEqual([]);
  });
});
