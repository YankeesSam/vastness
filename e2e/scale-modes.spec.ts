import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-055 (VN-SCL-001, VN-SCL-002, VN-SCL-003): switching between true and exaggerated scale in the real scene.

const EARTH = "./?t=2026-01-01T00:00:00Z&cam=399,2e4,0,20&still=1";

test.describe("scale modes", () => {
  test("VN-SCL-003: the switch animates over about 1 s and keeps the followed Earth framed", async ({ page }) => {
    await page.goto(EARTH);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-scale-amount", "0.00");
    await expect(canvas).toHaveAttribute("data-camera-distance", "2.000e+4");
    // VN-SCL-004: the scale bar reads the view width (2 x 20,000 km x tan 25 deg x 1280/(800 - bars) at the focus)
    const bar = page.getByRole("figure", { name: "Scale" }).locator("figcaption");
    await expect(bar).toHaveText(/^View width \d\d,\d00 km · .* AU · \d+(\.\d+)? light-milliseconds$/);
    // part way: neither end. Recorded by an observer set up before the switch, not polled after it: under load the
    // switch's own round trip can outlast the 1 s animation (D-008).
    await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      const seen: string[] = [];
      new MutationObserver(() => seen.push(c.dataset.scaleAmount ?? "")).observe(c, {
        attributes: true,
        attributeFilter: ["data-scale-amount"],
      });
      (window as unknown as { seen: string[] }).seen = seen;
    });
    await page.getByRole("combobox", { name: "Scale mode" }).selectOption("exaggerated");
    await expect(canvas).toHaveAttribute("data-scale-amount", "1.00");
    const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
    expect(seen.some((v) => Number(v) > 0 && Number(v) < 1)).toBe(true);
    // VN-SCL-002: Earth x1000, and the camera moved out with it (same apparent size), still following Earth
    await expect(canvas).toHaveAttribute("data-follow", "399");
    await expect(canvas).toHaveAttribute("data-camera-distance", "2.000e+7");
    await expect(page.getByRole("note")).toContainText("Sun ×40");
    await expect(bar).toContainText("million km");
    // VN-UI-002: the link carries the mode
    await expect.poll(() => page.evaluate(() => location.hash)).toContain("x=e");
    await page.screenshot({ path: test.info().outputPath("exaggerated-earth.png") });

    // back to true scale: the same view as before
    await page.getByRole("combobox", { name: "Scale mode" }).selectOption("true");
    await expect(canvas).toHaveAttribute("data-scale-amount", "0.00");
    await expect(canvas).toHaveAttribute("data-camera-distance", "2.000e+4");
    await expect(page.getByRole("note")).toHaveCount(0);
  });

  test("VN-SCL-003: with reduced motion the switch is instant", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(EARTH);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.evaluate(() => {
      const c = document.querySelector("canvas")!;
      const seen: string[] = [];
      new MutationObserver(() => seen.push(c.dataset.scaleAmount ?? "")).observe(c, {
        attributes: true,
        attributeFilter: ["data-scale-amount"],
      });
      (window as unknown as { seen: string[] }).seen = seen;
    });
    await page.getByRole("combobox", { name: "Scale mode" }).selectOption("exaggerated");
    await expect(canvas).toHaveAttribute("data-scale-amount", "1.00");
    expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["1.00"]);
  });

  test("VN-SCL-001, VN-SCL-002: a view can start exaggerated; markers and labels off leave the bodies", async ({
    page,
  }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z&cam=10,4.2e8,0,35&still=1&scale=exaggerated");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-scale-amount", "1.00");
    await expect(page.getByRole("combobox", { name: "Scale mode" })).toHaveValue("exaggerated");
    await expect(canvas).toHaveAttribute("data-labels", /Earth/);
    const layers = await openLayers(page);
    await layers.getByRole("checkbox", { name: "Markers" }).uncheck();
    await layers.getByRole("checkbox", { name: "Labels" }).uncheck();
    await expect(canvas).toHaveAttribute("data-labels", "");
    await page.screenshot({ path: test.info().outputPath("exaggerated-inner-bare.png") });
  });

  test("D-002: in exaggerated scale a trail meets its marker (LRO at the stretched Moon)", async ({ page }) => {
    await page.goto(
      "./?t=2026-01-01T00:00:00Z&cam=301,2e7,0,30&still=1&layers=bodies,markers,trails&scale=exaggerated",
    );
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-scale-amount", "1.00");
    await expect
      .poll(async () => Number(await canvas.getAttribute("data-trails")), { timeout: 10_000 })
      .toBeGreaterThan(0);
    // The Moon is drawn ~13 million km out from Earth; a trail left at true positions would part from LRO by that.
    await expect
      .poll(async () => Number(await canvas.getAttribute("data-trail-gap")), { timeout: 10_000 })
      .toBeLessThan(1);
    await page.screenshot({ path: test.info().outputPath("exaggerated-lro.png") });
    await page.getByRole("combobox", { name: "Scale mode" }).selectOption("true");
    await expect(canvas).toHaveAttribute("data-scale-amount", "0.00");
    await expect.poll(async () => Number(await canvas.getAttribute("data-trail-gap"))).toBeLessThan(1);
  });

  // T-303 (D-043, VN-SCN-005): the glow of the Sun drawn at x40 reaches past Earth. Its quad once took the camera's
  // rotation, so with the Sun beside the view its plane passed close to the camera and greyed the whole background.
  for (const [name, glow] of [
    ["the Sun's glow on", 1],
    ["the Sun's glow off", 0],
  ] as const) {
    test(`VN-SCL-002: the sky behind Earth stays dark with the Sun beside the view, ${name}`, async ({ page }) => {
      await page.addInitScript(
        (g) => localStorage.setItem("vastness.prefs", JSON.stringify({ welcomed: true, sky: { glow: g } })),
        glow,
      );
      await page.goto("./?t=2026-06-21T00:00:00Z&cam=399,4e7,90,10&still=1&layers=bodies,textures&scale=exaggerated");
      await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
      const shot = (await page.screenshot({ path: test.info().outputPath("sky.png") })).toString("base64");
      const sky = await page.evaluate(async (b64) => {
        const raw = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
        const img = await createImageBitmap(new Blob([raw], { type: "image/png" }));
        const g = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
        g.drawImage(img, 0, 0);
        // the brightest channel at points clear of Earth, the panels and the note
        return [
          [320, 120],
          [320, 500],
          [780, 120],
          [1000, 600],
          [1240, 120],
          [1240, 400],
          [1240, 700],
        ].map(([x, y]) => Math.max(...g.getImageData(x!, y!, 1, 1).data.slice(0, 3)));
      }, shot);
      // the page's own background is at most 11; the wash was 30 to 75
      expect(Math.max(...sky), `brightest channel at each point: ${sky.join(", ")}`).toBeLessThan(20);
    });
  }

  // T-305 (D-061): the rovers' points on the Moon showed with the markers off, cut into triangles by its surface
  test("VN-SCL-002: the dark Moon beside Earth shows no bright fragments with the markers off", async ({ page }) => {
    await page.goto("./?t=2026-06-21T00:00:00Z&still=1&layers=bodies&scale=exaggerated&cam=399,4e7,0,10");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // the paths are fetched after the first frame; the rovers' points come with them
    await expect(canvas).toHaveAttribute("data-traverse", /Lunokhod 1.*Yutu-2/, { timeout: 20_000 });
    await page.waitForTimeout(500);
    const shot = (await page.screenshot({ path: test.info().outputPath("moon.png") })).toString("base64");
    const bright = await page.evaluate(async (b64) => {
      const raw = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const img = await createImageBitmap(new Blob([raw], { type: "image/png" }));
      const g = new OffscreenCanvas(img.width, img.height).getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(475, 345, 90, 90).data; // the Moon, 36 px in radius about (519, 389)
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.max(d[i]!, d[i + 1]!, d[i + 2]!) > 150) n++;
      return n;
    }, shot);
    expect(bright, "pixels brighter than 150 (103 before the fix)").toBe(0);
  });
});
