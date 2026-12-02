import { expect, test } from "@playwright/test";

// VN-SCL-006: the "How vast is it?" tour drives the real scene: its first step sends a light pulse and runs time;
// Next steps on, and Escape skips back to the view as it was.
test("VN-SCL-006: the tour steps by keyboard and Escape puts the view back", async ({ page }) => {
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 30_000 });
  await page.getByRole("button", { name: "How vast is it?" }).click();
  const tour = page.getByRole("dialog", { name: /how vast is it/i });
  await expect(tour).toContainText("1 of 4");
  const pulse = page.getByRole("region", { name: "Light pulse" });
  await expect(pulse.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(tour.getByRole("button", { name: "Next" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tour).toContainText("2 of 4");
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
  await expect(pulse.getByRole("button", { name: "Stop" })).toHaveCount(0);
});
