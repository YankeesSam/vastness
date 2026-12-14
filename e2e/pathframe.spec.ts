import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-225, T-226 (VN-SCN-014, VN-SCN-015): paths seen from a chosen body, and turning with it.

test.describe("Paths seen from a body", () => {
  test("VN-SCN-014: from Earth the planets get trails (Mars' loop), set from the link and from the Layers popover", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const T = "2025-01-15T00:00:00Z";
    await page.goto(`./?t=${T}&still=1&cam=399,6e8,0,89#v=1&t=${T}&p=1&s=499&l=bmlot&z=399`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-path-frame", "399", { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-trails-pending", "0", { timeout: 30_000 });
    const framed = Number(await canvas.getAttribute("data-trails"));
    await page.screenshot({ path: test.info().outputPath("pathframe-earth-mars.png") });
    // back to the heliocentric view from the popover: the planets' and the Moon's trails go, the link drops z
    const dialog = await openLayers(page);
    const select = dialog.getByRole("combobox", { name: "Paths seen from" });
    await expect(select).toHaveValue("399");
    await select.selectOption("");
    await expect(canvas).toHaveAttribute("data-path-frame", "none");
    await expect
      .poll(async () => Number(await canvas.getAttribute("data-trails")), { timeout: 10_000 })
      .toBe(framed - 8); // Mercury, Venus, Mars .. Neptune and the Moon
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).not.toContain("z=");
    await select.selectOption("499");
    await expect(canvas).toHaveAttribute("data-path-frame", "499");
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toContain("z=499");
    expect(errors).toEqual([]);
  });

  test("VN-SCN-015: from Earth turning with the Sun, JWST's halo orbit about L2", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const T = "2025-06-01T00:00:00Z";
    await page.goto(`./?t=${T}&still=1&cam=399,5e6,0,60#v=1&t=${T}&p=1&s=-170&l=bmlotp&z=399r`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-path-frame", "399r", { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-trails-pending", "0", { timeout: 30_000 });
    await page.screenshot({ path: test.info().outputPath("pathframe-jwst-l2.png") });
    // VN-INF-017: the panel gives its place in that frame, beyond Earth on the line from the Sun
    const place = page.getByRole("region", { name: "Seen from Earth" });
    await expect(place).toContainText(/1,[0-9]{3},[0-9]{3} km beyond it on the line from the Sun/);
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Turn with the Sun-Earth line" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).toHaveAttribute("data-path-frame", "399");
    expect(errors).toEqual([]);
  });

  test("VN-CAT-013: Kamo'oalewa's panel offers Earth's turning frame, which then draws its loop around Earth", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const T = "2025-06-01T00:00:00Z";
    await page.goto(`./?t=${T}&still=1&cam=399,8e7,0,89#v=1&t=${T}&p=1&s=20469219&l=bmlotv`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-path-frame", "none");
    await page.getByRole("button", { name: "Show its path from Earth, turning with Earth" }).click();
    await expect(canvas).toHaveAttribute("data-path-frame", "399r", { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-trails-pending", "0", { timeout: 30_000 });
    await expect(page.getByRole("region", { name: "Seen from Earth" })).toContainText(/AU from Earth/);
    await page.screenshot({ path: test.info().outputPath("pathframe-kamooalewa.png") });
    expect(errors).toEqual([]);
  });
});
