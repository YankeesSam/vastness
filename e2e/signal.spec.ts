import { expect, test } from "@playwright/test";

// T-088 (VN-EXT-004): a command to Voyager 1 and its reply, followed in simulation time in the real scene.

test.describe("command light-time", () => {
  test("VN-EXT-004: a command to Voyager 1 takes about 23.6 hours each way in 2026", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2026-01-01T00:00:00Z&cam=399,3e9,0,20&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-signal", /./);
    const search = page.getByRole("searchbox", { name: "Search objects" });
    await search.fill("voyager 1");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Command and reply" });
    await region.getByRole("button", { name: "Send a command" }).click();
    // Voyager 1 is about 170 AU out: about 23.6 h of light each way
    await expect(region).toContainText(/Command on its way: reaches Voyager 1 in 23 h [3-4]\d m \d\d s\./);
    await expect(canvas).toHaveAttribute("data-signal", "up");
    await page.evaluate(() => {
      location.hash = "v=1&t=2026-01-01T12:00:00Z&p=1&s=-31&c=10,5e10,0,30&l=bumlos";
    });
    await expect(canvas).toHaveAttribute("data-signal", "up");
    await page.screenshot({ path: test.info().outputPath("signal-up.png") });
    await page.evaluate(() => {
      location.hash = "v=1&t=2026-01-02T12:00:00Z&p=1";
    });
    await expect(canvas).toHaveAttribute("data-signal", "down");
    await page.evaluate(() => {
      location.hash = "v=1&t=2026-01-03T00:00:00Z&p=1";
    });
    await expect(canvas).toHaveAttribute("data-signal", "done");
    expect(errors).toEqual([]);
  });
});
