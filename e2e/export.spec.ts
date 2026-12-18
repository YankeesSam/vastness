import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// T-260 (VN-WEB-006): export the view as a PNG at a multiple of the window size, and a time-lapse video.

/** Width and height from a PNG's IHDR chunk. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test.describe("export", () => {
  test("VN-WEB-006: Save picture downloads a PNG twice the window size, not blank", async ({ page }) => {
    test.slow(); // one frame at 2560 x 1600 in SwiftShader
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });

    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Export picture or video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export the view" });
    await dialog.getByLabel("Size").selectOption("2");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Save picture" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("vastness-2026-01-01T00-00-00Z.png");
    const bytes = await readFile((await download.path())!);
    expect(pngSize(bytes)).toEqual({ width: 2560, height: 1600 });
    await expect(dialog.getByRole("status")).toHaveText("Saved 2560 × 1600 PNG");

    // the picture holds the scene: decode it in the page and count lit pixels outside the credit band
    const lit = await page.evaluate(async (b64) => {
      const raw = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)); // no fetch: the CSP stays as shipped
      const img = await createImageBitmap(new Blob([raw], { type: "image/png" }));
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const d = ctx.getImageData(0, 0, img.width, img.height / 2).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 120) n++;
      return n;
    }, bytes.toString("base64"));
    expect(lit).toBeGreaterThan(50);

    // the view is back at its own size
    expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([1280, 800]);
  });

  test("VN-WEB-006: Record time-lapse saves a video of the view", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "MediaRecorder video types differ by engine; Chromium records WebM");
    test.slow();
    await page.goto("./?t=2026-01-01T00:00:00Z");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Export picture or video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export the view" });
    await dialog.getByRole("button", { name: "Record time-lapse" }).click();
    await expect(dialog.getByRole("button", { name: /^Stop and save \(2 s\)$/ })).toBeVisible({ timeout: 15_000 });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: /^Stop and save/ }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^vastness-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ\.webm$/);
    const bytes = await readFile((await download.path())!);
    expect(bytes.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML header: a WebM file
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
