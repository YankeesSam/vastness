import { expect, test } from "@playwright/test";

// T-035 (VN-PRF-004): first render under 3 s on simulated fast 4G. T-046 (VN-UI-005): the first render is the frame
// with the Sun, planets and Moon (data-first-frame); spacecraft stream in after it under a quiet status line. The profile is Chrome DevTools' "Fast 4G"
// preset (9 Mbit/s down, 1.5 Mbit/s up, 60 ms, with DevTools' own adjustments: latency x2.75, throughput x0.9).
const FAST_4G = {
  offline: false,
  latency: 60 * 2.75,
  downloadThroughput: ((9 * 1000 * 1000) / 8) * 0.9,
  uploadThroughput: ((1.5 * 1000 * 1000) / 8) * 0.9,
};
const FIRST_RENDER_MS = 3000;

test("VN-PRF-004: first render under 3 s on simulated fast 4G with an empty cache", async ({ page }) => {
  // D-024 (T-232): timed in the page, from navigation start to the moment the canvas takes data-first-frame. Timed
  // from the test instead, the result was bimodal, 1.6 s or 2.9..3.6 s: expect() polls at 100, 250, 500 and then
  // 1000 ms intervals, so a first frame at about 1.9 s was seen only at the next poll, near 2.9 s.
  await page.addInitScript(() => {
    new MutationObserver((records, obs) => {
      for (const r of records) {
        const el = r.target as Element;
        if (r.attributeName === "data-first-frame" && el.getAttribute("data-first-frame") === "1") {
          (window as unknown as { __firstFrameMs: number }).__firstFrameMs = performance.now();
          obs.disconnect();
        }
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-first-frame"] });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", FAST_4G);

  // D-055 (T-298): the bundle must arrive gzipped, as vastness.page sends it, or the time is not the shipped app's.
  const bundle = page.waitForResponse((r) => /\/assets\/index-[^/]+\.js$/.test(r.url()));
  const start = Date.now();
  await page.goto("./", { waitUntil: "commit" });
  expect((await bundle).headers()["content-encoding"]).toBe("gzip");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-first-frame", "1", { timeout: 10_000 });
  const seen = Date.now() - start;
  const elapsed = Math.round(
    await page.evaluate(() => (window as unknown as { __firstFrameMs: number }).__firstFrameMs),
  );
  test.info().annotations.push({ type: "first-render-ms", description: String(elapsed) });
  console.log(`first render on fast 4G: ${elapsed} ms (seen by the test after ${seen} ms)`);
  expect(elapsed).toBeGreaterThan(0);
  expect(elapsed).toBeLessThan(FIRST_RENDER_MS);

  // VN-UI-005: the spacecraft arrive afterwards and the loading note clears; nothing blocks the view meanwhile.
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  console.log(`all objects on fast 4G: ${Date.now() - start} ms`);
  await expect(canvas).not.toHaveAttribute("data-spacecraft", "0");
  await expect(page.getByRole("status").filter({ hasText: "Loading trajectories" })).toHaveCount(0, {
    timeout: 20_000,
  });
});

// T-075 (VN-PRF-001): the ?stats overlay shows the frame rate and frame times, the drawing buffer and the renderer
// counts. 60 fps itself is demonstrated on the reference machine (docs/TESTBED.md), not in SwiftShader.
test("VN-PRF-001: ?stats shows a live frame rate, frame times, buffer size, tier and renderer counts", async ({
  page,
}) => {
  await page.goto("./?stats");
  await expect(page.locator("canvas")).toHaveAttribute("data-first-frame", "1", { timeout: 20_000 });
  const stats = page.getByLabel("Render statistics");
  await expect(stats).toBeVisible();
  await expect(stats).not.toHaveAttribute("data-fps", "0.0", { timeout: 5_000 });
  const fps = Number(await stats.getAttribute("data-fps"));
  console.log(`?stats frame rate in SwiftShader: ${fps} fps`);
  expect(fps).toBeGreaterThan(0);
  await expect(stats).toContainText("1280×800");
  await expect(stats).toContainText(/p95 \d+\.\d ms/);
  await expect(stats).toContainText(/draws\s*[1-9]/);
});

test("VN-PRF-001: without ?stats there is no overlay", async ({ page }) => {
  await page.goto("./");
  await expect(page.locator("canvas")).toHaveAttribute("data-first-frame", "1", { timeout: 20_000 });
  await expect(page.getByLabel("Render statistics")).toHaveCount(0);
});
