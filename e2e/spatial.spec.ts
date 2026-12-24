import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// T-280 (VN-ACC-005): the objects around the camera as notes from their directions, and the selected one spoken. The
// page's own Web Audio runs; the panners and what the speech is given are recorded.

interface Heard {
  pans: number[][];
  said: string[];
}
declare global {
  interface Window {
    around: Heard;
  }
}

for (const voice of [true, false])
  test(`VN-ACC-005: objects sound from their directions and the selected one is ${voice ? "spoken" : "announced where there is no voice"}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript((voice) => {
      const around: Heard = (window.around = { pans: [], said: [] });
      const Panner = window.PannerNode;
      window.PannerNode = class extends Panner {
        constructor(ctx: BaseAudioContext, o?: PannerOptions) {
          super(ctx, o);
          around.pans.push([o!.positionX!, o!.positionY!, o!.positionZ!]);
        }
      };
      window.SpeechSynthesisUtterance = class {
        constructor(readonly text: string) {}
      } as unknown as typeof SpeechSynthesisUtterance;
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => (voice ? [{ lang: "en-US", localService: true, default: true }] : []),
          cancel: () => {},
          speak: (u: { text: string }) => void around.said.push(u.text),
        },
      });
    }, voice);
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1&cam=10,1e9,0,60");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Sound" }).click();
    const dialog = page.getByRole("dialog", { name: "Sound" });
    await dialog.getByRole("button", { name: "Play the objects around you" }).click();
    await expect(dialog.getByTestId("around-now")).toContainText("Sun (ahead)");
    // ahead is -z; the planets are to both sides of the Sun
    await expect
      .poll(() => page.evaluate(() => window.around.pans.some(([x, y, z]) => z! < -0.99 && Math.hypot(x!, y!) < 0.1)), {
        timeout: 20_000,
      })
      .toBe(true);
    const xs = await page.evaluate(() => window.around.pans.map((p) => p[0]!));
    expect(Math.min(...xs)).toBeLessThan(-0.02);
    expect(Math.max(...xs)).toBeGreaterThan(0.02);
    const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map((v) => v.id)).toEqual([]);
    await page.screenshot({ path: test.info().outputPath("around.png") });
    await dialog.getByRole("button", { name: "Close" }).click();

    await page.getByRole("button", { name: "Mars", exact: true }).click();
    const words = /^Mars\. 3\d\d million kilometres from Earth\. Light takes 20 minutes \d+ seconds?\.$/;
    const region = page.getByRole("status", { name: "Spoken selection" });
    if (voice) {
      await expect.poll(() => page.evaluate(() => window.around.said.at(-1))).toMatch(words);
      await expect(region).toHaveText("");
    } else await expect(region).toHaveText(words);

    const said = await page.evaluate(() => window.around.said.length);
    await page.getByRole("button", { name: "Stop sound" }).click();
    await page.getByRole("button", { name: "Venus", exact: true }).click();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.around.said.length)).toBe(said);
    expect(errors).toEqual([]);
  });
