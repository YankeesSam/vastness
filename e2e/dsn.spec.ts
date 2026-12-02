import { expect, test } from "@playwright/test";

// T-110 (VN-EXT-012): the Deep Space Network snapshot: complexes on Earth, links near the snapshot's time, and a
// command (VN-EXT-004) to a spacecraft a dish was tracking.

test.describe("Deep Space Network", () => {
  test("VN-EXT-012: the complexes are on Earth; at the snapshot, lines to the spacecraft being tracked", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2026-01-01T00:00:00Z&cam=399,8e7,30,30&still=1#v=1&t=2026-01-01T00:00:00Z&p=1&l=bmlosr");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const region = page.getByRole("region", { name: "Deep Space Network" });
    await expect(region).toContainText("Snapshot of DSN Now at");
    // a year from the snapshot: the three complexes, no links
    await expect(canvas).toHaveAttribute("data-dsn", "3:0");
    await expect(region).toContainText("Links are drawn within an hour of it.");
    await region.getByRole("button", { name: "Go to the snapshot" }).click();
    await expect(canvas).toHaveAttribute("data-dsn", /^3:[1-9]\d*$/);
    await page.screenshot({ path: test.info().outputPath("dsn-snapshot.png") });
    const command = region.getByRole("button", { name: /^Send a command to / }).first();
    await command.click();
    await expect(page.getByRole("region", { name: "Command and reply" })).toContainText("Command on its way");
    await expect(canvas).toHaveAttribute("data-signal", "up");
    expect(errors).toEqual([]);
  });
});
