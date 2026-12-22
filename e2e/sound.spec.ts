import { expect, test } from "@playwright/test";

// T-279 (VN-UI-010): resonances as rhythm and the solar wind as a tone, through the browser's Web Audio.

interface Heard {
  contexts: AudioContext[];
  notes: number[];
}
declare global {
  interface Window {
    heard: Heard;
  }
}

test("VN-UI-010: silent until asked; a rhythm plays, the wind follows the time, and Stop closes the output", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const heard: Heard = (window.heard = { contexts: [], notes: [] });
    const Context = window.AudioContext;
    window.AudioContext = class extends Context {
      constructor() {
        super();
        heard.contexts.push(this);
      }
    };
    const Osc = window.OscillatorNode;
    window.OscillatorNode = class extends Osc {
      constructor(ctx: BaseAudioContext, o?: OscillatorOptions) {
        super(ctx, o);
        heard.notes.push(o?.frequency ?? 0);
      }
    };
  });
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const stop = page.getByRole("button", { name: "Stop sound" });
  await expect(stop).toHaveCount(0);

  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Sound" }).click();
  const dialog = page.getByRole("dialog", { name: "Sound" });
  await expect(dialog.getByTestId("wind-now")).toContainText("Silent: nothing measured at the time shown");
  await page.screenshot({ path: test.info().outputPath("sound.png") });
  expect(await page.evaluate(() => window.heard.contexts.length)).toBe(0);

  await dialog.getByLabel("One cycle lasts").selectOption("2");
  await dialog.getByRole("button", { name: "Play Io, Europa and Ganymede" }).click();
  // 6 beats are handed over at once and the 7th once the audio clock runs, which can take seconds on a cold start
  await expect
    .poll(() => page.evaluate(() => window.heard.notes.length), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(7);
  // Io two octaves over Ganymede, Europa one: 4:2:1
  expect(await page.evaluate(() => [...new Set(window.heard.notes)].sort((a, b) => a - b))).toEqual([165, 330, 660]);
  expect(await page.evaluate(() => window.heard.contexts[0]!.state)).toBe("running");

  await dialog.getByRole("button", { name: "Play the measured day, 1 hour a second" }).click();
  await expect(dialog.getByTestId("wind-now")).toContainText(/\d+ km\/s, [\d.]+ protons\/cm³ \(\w+, NOAA SWPC\)/);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);

  await stop.click(); // still playing after the dialog closed
  await expect(stop).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.heard.contexts.map((c) => c.state))).toEqual(["closed", "closed"]);
  expect(errors).toEqual([]);
});

test("VN-UI-010, VN-PRF-005: on a phone the Stop button hangs under the top bar and moves nothing in it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  const menu = page.getByRole("button", { name: "Menu" });
  const before = await menu.boundingBox();
  await menu.click();
  await page.getByRole("menuitem", { name: "Sound" }).click();
  const dialog = page.getByRole("dialog", { name: "Sound" });
  await dialog.getByRole("button", { name: "Play Neptune and Pluto" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  expect(await menu.boundingBox()).toEqual(before);
  const stop = page.getByRole("button", { name: "Stop sound" });
  await expect(stop).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: test.info().outputPath("sound-phone.png") });
  await stop.click();
  await expect(stop).toHaveCount(0);
});
