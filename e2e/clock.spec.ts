import { expect, test } from "@playwright/test";

// T-282 (VN-INF-024): Voyager 1's clock against Earth's, added up over its real track since 1977.

test("VN-INF-024: Voyager 1's clock gains about 1.2 ms a day and is about 21 s ahead", async ({ page }) => {
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const search = page.getByRole("combobox", { name: "Search objects" });
  await search.fill("voyager 1");
  await search.press("Enter");
  const clock = page.getByRole("region", { name: "Clock" });
  await expect(clock.getByTestId("clock-rate")).toContainText(/gains 1\.\d+ milliseconds a day/, { timeout: 20_000 });
  await clock.getByRole("button", { name: "Add it up since launch" }).click();
  await expect(clock.getByTestId("clock-total")).toHaveText(
    /^Ahead of Earth's clocks by 2[01](\.\d)? seconds at 2026-01-01, counted from 1977-09-\d\d, where its stored track begins\.$/,
    { timeout: 30_000 },
  );
});
