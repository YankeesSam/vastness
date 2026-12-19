import { expect, test } from "@playwright/test";

// T-123 (VN-EXT-021): mission images from the NASA Image and Video Library in a spacecraft's info panel.

test("VN-EXT-021: Cassini's panel shows its images, each loaded and credited with its NASA ID", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const files: string[] = [];
  page.on("response", (r) => {
    const m = r.url().match(/\/images\/(.+\.jpg)$/);
    if (m && r.status() === 200) files.push(m[1]!);
  });
  await page.goto("./?t=2010-01-01T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  expect(files).toEqual([]); // nothing until a spacecraft is chosen
  const search = page.getByRole("combobox", { name: "Search objects" });
  await search.fill("cassini");
  await search.press("Enter");
  const fig = page.locator("[data-images]");
  await expect(fig).toHaveAttribute("data-image", "PIA22766");
  await expect(fig).toContainText("NASA ID PIA22766");
  await expect(fig).toContainText("1 of 3");
  const img = fig.getByRole("img");
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(480);
  await fig.getByRole("button", { name: "Next image" }).click();
  await expect(fig).toHaveAttribute("data-image", "PIA04603");
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(480);
  await page.screenshot({ path: test.info().outputPath("images-cassini.png") });
  expect(files).toEqual(["PIA22766.jpg", "PIA04603.jpg"]);
  expect(errors).toEqual([]);
});

test("VN-EXT-021 rev T, VN-INF-008: Saturn's panel shows Cassini's portrait, and its visitors lead to Cassini", async ({
  page,
}) => {
  await page.goto("./?t=2010-01-01T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const search = page.getByRole("combobox", { name: "Search objects" });
  await search.fill("saturn");
  await search.press("Enter");
  const fig = page.locator("[data-images]");
  await expect(fig).toHaveAttribute("data-image", "PIA06193");
  const img = fig.getByRole("img");
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(480);
  const info = page.getByRole("region", { name: "Info" });
  await expect(info.getByLabel("Facts about Saturn")).toContainText("Known moons");
  const visits = info.getByRole("list", { name: "Visited by" });
  await expect(visits).toContainText("Pioneer 11 flew by, 1979-09-01");
  await visits.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("saturn-panel.png") });
  await visits.getByRole("button", { name: "Cassini" }).click();
  await expect(
    page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Cassini" }),
  ).toBeVisible();
});

test("VN-EXT-036: an Earth satellite's panel shows its photo (the ISS from a Dragon), loaded and credited", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("./?t=2026-06-01T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const search = page.getByRole("combobox", { name: "Search objects" });
  await search.fill("International Space Station");
  await search.press("Enter");
  const fig = page.locator("[data-images]");
  await expect(fig).toHaveAttribute("data-image", "iss072e316172");
  await expect(fig).toContainText("NASA/JSC");
  const img = fig.getByRole("img");
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(480);
  await page.screenshot({ path: test.info().outputPath("images-iss.png") });
  expect(errors).toEqual([]);
});
