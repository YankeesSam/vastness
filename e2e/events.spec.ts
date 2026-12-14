import { expect, test } from "@playwright/test";

// T-246 (VN-INF-021): the events finder in the inspector: the events around the time shown, each with a jump to its
// time; next and previous step from the time shown.

test.describe("events finder", () => {
  test("VN-INF-021: jump to the 2024-04-08 total solar eclipse, then step to the next event", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./?t=2024-03-01T00:00:00Z");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("earth");
    await search.press("Enter");
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await inspector.getByRole("tab", { name: "Events" }).click();
    const list = inspector.getByRole("list", { name: "Events" });
    await expect(list).toBeVisible({ timeout: 20_000 });
    await expect(list).toContainText("2024-04-08 18:");
    await list.getByRole("button", { name: /^Go to Total solar eclipse, 2024-04-08/ }).click();
    const bar = page.getByRole("contentinfo", { name: "Time" });
    await expect(bar).toContainText("Paused");
    // NASA's greatest eclipse 18:17:16 UTC; the finder is within 10 minutes (src/core/events.test.ts)
    await expect(bar.locator("time")).toHaveText(/^2024-04-08 18:(0[7-9]|1\d|2[0-7]):\d\d UTC$/);
    await inspector.getByRole("button", { name: "Next event" }).click();
    await expect(bar.locator("time")).not.toHaveText(/^2024-04-08 18:/);
    await expect(bar.locator("time")).toHaveText(/^2024-0[4-9]-/);
    await page.screenshot({ path: test.info().outputPath("events.png") });
    expect(errors).toEqual([]);
  });
});
