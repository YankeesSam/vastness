import { expect, test } from "@playwright/test";

// T-258 (VN-CAM-007): ride along. Voyager 1 leaving Jupiter, seconds from a narrow-angle image of it (public/attitude
// voyager-1-issna.bin): the camera sits on the spacecraft along the camera's boresight with both cameras' fields of
// view as frames; Escape ends the ride. Years later there are no images and the option says why.

test.describe("ride along", () => {
  test("VN-CAM-007: Voyager 1 at Jupiter: rides along the narrow-angle camera, frames drawn; Escape ends it", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=1979-03-08T09:22:30Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("voyager 1");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Ride along" });
    await expect(region.locator("[data-ride-offer]")).toHaveAttribute("data-ride-offer", "yes", { timeout: 20_000 });
    const narrow = region.getByRole("button", { name: "Ride along the Narrow-angle camera (ISS)" });
    await expect(narrow).toBeEnabled({ timeout: 20_000 });
    await narrow.click();
    await expect(canvas).toHaveAttribute("data-ride", "-31:issna", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-ride-image", "yes");
    await expect(region).toContainText("Looking along the Narrow-angle camera (ISS)");
    // D-044: no width of a view about the spacecraft while looking out of it
    const caption = page.getByRole("figure", { name: "Scale" }).locator("figcaption");
    await expect(caption).toHaveText(/^Field of view [\d.]+° × [\d.]+°$/);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: test.info().outputPath("voyager-1-ride-jupiter.png") });
    await canvas.focus();
    await page.keyboard.press("Escape");
    await expect(canvas).toHaveAttribute("data-ride", "");
    await expect(canvas).toHaveAttribute("data-follow", "-31");
    await expect(caption).toHaveText(/^View width /);
    expect(errors).toEqual([]);
  });

  test("VN-CAM-007: outside the camera pointing the option is off and says why", async ({ page }) => {
    await page.goto("./?t=1990-01-01T00:00:00Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("voyager 1");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Ride along" });
    await expect(region).toContainText("Voyager 1's camera pointing covers only 1979-01-04 to 1979-04-13", {
      timeout: 20_000,
    });
    await expect(region.getByRole("button", { name: "Ride along the Wide-angle camera (ISS)" })).toBeDisabled();
  });
});
