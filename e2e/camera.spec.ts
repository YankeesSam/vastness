import { expect, test } from "@playwright/test";

// T-030 (VN-CAM-001): wheel, keys and drags reach the camera; T-031 (VN-CAM-002, VN-CAM-003) adds fly-to and follow.

const distance = async (page: import("@playwright/test").Page) =>
  Number(await page.locator("canvas").getAttribute("data-camera-distance"));

test.describe("camera", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  });

  test("VN-CAM-001: one wheel notch zooms by a fixed ratio, keys zoom and orbit, drag orbits", async ({ page }) => {
    const canvas = page.locator("canvas");
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const d0 = await distance(page);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => distance(page)).toBeCloseTo(d0 * 1.15, -1);
    await page.keyboard.press("+");
    await expect.poll(() => distance(page)).toBeCloseTo(d0, -1);

    const before = await canvas.screenshot();
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 200, box.y + box.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(canvas).toHaveAttribute("data-follow", "399"); // orbiting keeps following
    expect((await canvas.screenshot()).equals(before)).toBe(false);
  });

  test("VN-CAM-003: a pan releases follow", async ({ page }) => {
    const canvas = page.locator("canvas");
    const box = (await canvas.boundingBox())!;
    await expect(canvas).toHaveAttribute("data-follow", "399");
    await page.keyboard.down("Shift");
    await page.mouse.move(box.x + 600, box.y + 400);
    await page.mouse.down();
    await page.mouse.move(box.x + 650, box.y + 420, { steps: 3 });
    await page.mouse.up();
    await page.keyboard.up("Shift");
    await expect(canvas).toHaveAttribute("data-follow", "");
  });

  test("VN-CAM-002, VN-CAM-003: choosing Mars flies there in under 4 s, follows it, Escape releases", async ({
    page,
  }) => {
    const canvas = page.locator("canvas");
    // D-059: timed inside the page, from the click's pointerdown to data-follow naming Mars, as D-005 does below:
    // Playwright's polling adds up to seconds on a busy machine
    await canvas.evaluate((el) => {
      const w = window as unknown as { flyT0?: number; flyMs?: number };
      document.addEventListener("pointerdown", () => (w.flyT0 ??= performance.now()), { capture: true });
      new MutationObserver(() => {
        if (el.dataset.follow === "499" && w.flyT0 !== undefined) w.flyMs ??= performance.now() - w.flyT0;
      }).observe(el, { attributes: true, attributeFilter: ["data-follow"] });
    });
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    await expect(canvas).toHaveAttribute("data-flying", "499");
    await expect(canvas).toHaveAttribute("data-follow", "499", { timeout: 15_000 });
    const elapsed = await page.evaluate(() => (window as unknown as { flyMs: number }).flyMs);
    test.info().annotations.push({ type: "fly-to-ms", description: String(elapsed) });
    expect(elapsed).toBeGreaterThan(500); // it flew
    expect(elapsed).toBeLessThan(4000); // VN-CAM-002
    await expect(canvas).toHaveAttribute("data-flying", "");
    await expect(canvas).toHaveAttribute("data-camera-distance", (3389.5 * 4).toPrecision(4)); // four radii
    await page.keyboard.press("Escape");
    await expect(canvas).toHaveAttribute("data-follow", "");
  });

  test("VN-CAM-006: with reduced motion, choosing Mars cuts there at once", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const canvas = page.locator("canvas");
    const flying: string[] = [];
    await page.exposeFunction("noteFlying", (v: string) => flying.push(v));
    // D-005: the cut is timed inside the page, from the click's pointerdown to data-follow naming Mars, so
    // Playwright's own round trips (actionability checks, polling) under load are not counted against the app.
    await canvas.evaluate((el) => {
      const w = window as unknown as { noteFlying(v: string): void; cutT0?: number; cutMs?: number };
      document.addEventListener("pointerdown", () => (w.cutT0 ??= performance.now()), { capture: true });
      new MutationObserver(() => {
        w.noteFlying(el.dataset.flying ?? "");
        if (el.dataset.follow === "499" && w.cutT0 !== undefined) w.cutMs ??= performance.now() - w.cutT0;
      }).observe(el, {
        attributes: true,
        attributeFilter: ["data-flying", "data-follow"],
      });
    });
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    await expect(canvas).toHaveAttribute("data-follow", "499", { timeout: 2000 });
    const cutMs = await page.evaluate(() => (window as unknown as { cutMs?: number }).cutMs);
    expect(cutMs).toBeDefined();
    expect(cutMs!).toBeLessThan(1500);
    await expect(canvas).toHaveAttribute("data-camera-distance", (3389.5 * 4).toPrecision(4));
    // the flight lasted at most a frame or two: no intermediate distance was ever drawn
    expect(flying.filter((v) => v === "499").length).toBeLessThanOrEqual(1);
  });
});
