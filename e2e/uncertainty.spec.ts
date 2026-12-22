import { expect, test } from "@playwright/test";

// T-278 (VN-SCN-026): the orbit uncertainty clouds. Off by default. 'Oumuamua's grows from thousands of km while it was
// watched to hundreds of thousands nine years later; Apophis' ends at the 2029 pass.

const clouds = async (page: import("@playwright/test").Page, t: string, cam: string, layers = "bodies,uncertainty") => {
  await page.goto(`./?t=${t}T00:00:00Z&cam=${cam}&still=1&layers=${layers}`);
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
};

test.describe("Orbit uncertainty clouds", () => {
  test("VN-SCN-026: 'Oumuamua's cloud grows away from the arc; Apophis' ends in 2029", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    await clouds(page, "2017-11-20", "50788063,2e6,30,30", "bodies");
    await expect(canvas).not.toHaveAttribute("data-uncertainty", /.*/);

    const spread = async () => Number((await canvas.getAttribute("data-uncertainty"))!.split(":")[1]);
    await clouds(page, "2017-11-20", "50788063,2e6,30,30");
    await expect(canvas).toHaveAttribute("data-uncertainty", /^1:[1-9]/, { timeout: 20_000 });
    const early = await spread();
    await page.screenshot({ path: test.info().outputPath("oumuamua-2017.png") });
    await clouds(page, "2026-12-22", "50788063,2e6,30,30");
    await expect(canvas).toHaveAttribute("data-uncertainty", /^1:[1-9]/, { timeout: 20_000 });
    expect(await spread()).toBeGreaterThan(20 * early);
    await page.screenshot({ path: test.info().outputPath("oumuamua-2026.png") });

    await clouds(page, "2029-04-08", "20099942,10,30,30");
    await expect(canvas).toHaveAttribute("data-uncertainty", /^1:1\.\d+$/, { timeout: 20_000 });
    await page.screenshot({ path: test.info().outputPath("apophis-2029.png") });
    await clouds(page, "2029-04-20", "20099942,10,30,30");
    await expect(canvas).toHaveAttribute("data-uncertainty", /^0:0/, { timeout: 20_000 });
    expect(errors).toEqual([]);
  });
});
