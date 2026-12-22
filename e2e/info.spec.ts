import { expect, test } from "@playwright/test";

// T-033 (VN-INF-001, VN-INF-002, VN-INF-004): choosing a body shows its read-outs; the unit choice sticks.

test.describe("info panel", () => {
  test("VN-INF-001, VN-INF-004: Mars's read-outs in km, then AU after a reload", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    const info = page.getByRole("region", { name: "Info" });
    await expect(
      page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Mars" }),
    ).toBeVisible();
    const readouts = info.getByLabel("Read-outs");
    await expect(readouts).toContainText(/Distance from the Sun\s*2\d\d,\d{3},\d{3} km/); // 206.6 to 249.3 million km
    await expect(readouts).toContainText(/\d+ m \d\d s/);
    // VN-INF-006 (D-034): the catalog's summary and sources for a natural body
    await expect(info.getByRole("region", { name: "About Mars" })).toContainText("iron oxide");
    // VN-INF-007 (T-209): the facts sheet
    await expect(info.getByLabel("Facts about Mars")).toContainText(/Mean radius\s*3,396 km/);
    await page.screenshot({ path: test.info().outputPath("info-mars.png") });
    await info.getByRole("combobox", { name: "Distance units" }).selectOption("au");
    await expect(readouts).toContainText(/1\.\d{5} AU/);
    await page.reload();
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    await expect(page.getByRole("region", { name: "Info" }).getByLabel("Read-outs")).toContainText(/1\.\d{5} AU/);
  });

  // T-277: the source behind a number, on a desktop and in the phone's sheet
  for (const [where, viewport] of [
    ["desktop", { width: 1280, height: 800 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    test(`VN-INF-023: Mars's distance from Earth opens its Horizons sources (${where})`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
      await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
      const info = page.getByRole("region", { name: "Info" });
      if (where === "phone") await page.getByRole("button", { name: "Side panel" }).click();
      await page.getByRole("button", { name: "Mars", exact: true }).click();
      // a choice drops the phone's sheet to its peek (T-154): open it again to read
      if (where === "phone") await page.getByRole("button", { name: /sheet/i }).press("ArrowUp");
      const value = info.getByLabel("Read-outs").getByRole("button").nth(1);
      await value.click();
      const dialog = page.getByRole("dialog", { name: "Source of Distance from Earth" });
      const mars = dialog.getByRole("region", { name: "Source of Mars" });
      await expect(mars).toContainText("COMMAND='499'");
      await expect(mars).toContainText(/at most [\d.]+ km from 20\d\d-01-01/);
      await expect(dialog.getByRole("region", { name: "Source of Earth" })).toContainText("COMMAND='399'");
      const box = (await dialog.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      await page.screenshot({ path: test.info().outputPath(`info-source-${where}.png`) });
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(value).toBeFocused();
    });
  }

  // T-212..T-214 (VN-INF-009..011): measure to another object, travel times, and Earth as seen from the selection
  test("VN-INF-009, VN-INF-010, VN-INF-011: Mars measures to Jupiter, with travel times and Earth from Mars", async ({
    page,
  }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    const info = page.getByRole("region", { name: "Info" });
    const measure = info.getByRole("region", { name: "Measure" });
    await expect(measure.getByLabel("Measured")).toContainText(/Mars to Earth\s*[\d,]+ km/);
    await measure.getByRole("combobox", { name: "Measure to" }).selectOption({ label: "Jupiter" });
    // Mars to Jupiter is 3.4 to 6.4 AU: 500 to 960 million km, 28 to 54 light-minutes
    await expect(measure.getByLabel("Measured")).toContainText(/Mars to Jupiter\s*[5-9]\d\d,\d{3},\d{3} km/);
    await expect(measure.getByRole("list", { name: "Travel time" })).toContainText(/Light: \d\d min \d+ s/);
    await expect(measure.getByRole("list", { name: "Travel time" })).toContainText(/On foot: [\d,]+ years/);
    const earth = info.getByLabel("Earth seen from Mars");
    await expect(earth).toContainText(/Apparent size\s*[\d.]+″ across/);
    await expect(earth).toContainText(/magnitude -?\d\.\d, bright enough for the naked eye/);
    await measure.screenshot({ path: test.info().outputPath("info-measure.png") });
  });

  test("VN-INF-013: Mars' Hill sphere, and JWST in the Sun's domain near Sun-Earth L2", async ({ page }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const info = page.getByRole("region", { name: "Info" });
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    // Mars 1.38 to 1.67 AU from the Sun: Hill sphere 0.98 to 1.18 million km, sphere of influence 530,000 to 640,000 km
    const mars = info.getByLabel("Gravity of Mars");
    await expect(mars).toContainText(/Hill sphere radius\s*1,(0[0-9]|1[0-8])0,000 km/);
    await expect(mars).toContainText(/Sphere of influence\s*(5[3-9]|6[0-4])\d,000 km/);
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("James Webb");
    await search.press("Enter");
    // JWST's halo orbit about L2 has an amplitude of about 800,000 km (NASA)
    const jwst = info.getByLabel("Gravity at James Webb Space Telescope");
    await expect(jwst).toContainText(/Nearest Lagrange point\s*Sun-Earth L2, [1-9]\d{0,2},\d00 km/);
  });

  test("VN-INF-014: Juno's Hill sphere crossings: Earth at launch and its 2013 flyby, Jupiter from 2016", async ({
    page,
  }) => {
    test.slow(); // the whole track, 2011 on, is loaded and searched
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("Juno");
    await search.press("Enter");
    const info = page.getByRole("region", { name: "Info" });
    await info.getByRole("button", { name: "Find Hill sphere crossings" }).click();
    const list = info.getByRole("list", { name: "Hill sphere crossings" });
    await expect(list).toBeVisible({ timeout: 60_000 });
    await expect(info.getByText(/At the start of its stored track: inside Earth's Hill sphere/)).toBeVisible();
    await expect(list).toContainText(/2011-08-\d\d \d\d:\d\d UTC: left Earth's Hill sphere/); // launched 2011-08-05
    // the Earth flyby of 2013-10-09 (NASA)
    await expect(list).toContainText(/2013-(09|10)-\d\d \d\d:\d\d UTC: entered Earth's Hill sphere/);
    await expect(list).toContainText(/2013-10-\d\d \d\d:\d\d UTC: left Earth's Hill sphere/);
    // Jupiter orbit insertion 2016-07-05 (NASA); Jupiter's Hill sphere is about 53 million km in radius, crossed at
    // 5 to 7 km/s on approach: 88 to 123 days before, 2016-03-04 to 2016-04-08
    await expect(list).toContainText(/2016-0[34]-\d\d \d\d:\d\d UTC: entered Jupiter's Hill sphere/);
    await expect(list).not.toContainText(/left Jupiter's/);
    await list.screenshot({ path: test.info().outputPath("juno-crossings.png") });
  });

  test("VN-EXT-017: Earth's panel shows the EPIC image nearest the time shown, loaded, with its capture time", async ({
    page,
  }) => {
    await page.goto("./?t=2024-05-12T00:00:00Z");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Earth", exact: true }).click();
    const fig = page.getByRole("region", { name: "Info" }).locator("figure[data-epic]");
    // the Kp 9 storm of 2024-05-10 is in the series; its image is the nearest to 2024-05-12
    await expect(fig).toHaveAttribute("data-epic", /^2024-05-10T/);
    await expect(fig).toContainText(/2024-05-10 \d\d:\d\d UTC, 2 days before the time shown/);
    const img = fig.locator("img");
    await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth)).toBe(512);
    await fig.screenshot({ path: test.info().outputPath("info-earth-epic.png") });
  });

  // T-151 (VN-UI-001, D-025): the inspector is its own panel right of the view, and the camera centres its target in
  // the area between the side panel and the inspector, not in the window
  test("VN-UI-001: the inspector beside the view, and the target centred in the free area", async ({ page }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Earth", exact: true }).click();
    await expect(canvas).toHaveAttribute("data-follow", "399", { timeout: 6000 });
    const inspector = page.getByRole("complementary", { name: "Inspector" });
    await expect(inspector).toBeVisible();
    const side = (await page.locator("#side-panel").boundingBox())!;
    const insp = (await inspector.boundingBox())!;
    const top = (await page.getByRole("banner").boundingBox())!;
    const bar = (await page.getByRole("contentinfo", { name: "Time" }).boundingBox())!;
    expect(insp.x).toBeGreaterThan(side.x + side.width + 400); // right of the view, not in the side panel
    const free = { x: (side.x + side.width + insp.x) / 2, y: (top.y + top.height + bar.y) / 2 };
    const shift = (await canvas.getAttribute("data-view-shift"))!.split(",").map(Number);
    expect(Math.abs(640 + shift[0]! - free.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(400 + shift[1]! - free.y)).toBeLessThanOrEqual(1);
    // a click on the free centre picks Earth, which the camera follows there
    await page.getByRole("button", { name: "Close inspector" }).click();
    await expect(inspector).toHaveCount(0);
    await expect
      .poll(async () => (await canvas.getAttribute("data-view-shift"))!.split(",").map(Number)[0])
      .toBe(Math.round((side.x + side.width) / 2));
    const s2 = (await canvas.getAttribute("data-view-shift"))!.split(",").map(Number);
    await page.mouse.click(side.x + side.width + 30, bar.y - 30); // empty sky: clears the selection
    await page.mouse.click(640 + s2[0]!, 400 + s2[1]!);
    await expect(
      page.getByRole("complementary", { name: "Inspector" }).getByRole("heading", { name: "Earth" }),
    ).toBeVisible();
  });

  test("VN-INF-025: the Sun's panel charts the delta-v from Earth's orbit (T-292)", async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: "Sun", exact: true }).click();
    const chart = page.getByRole("list", { name: "Delta-v from Earth's orbit" });
    await chart.scrollIntoViewIfNeeded();
    await expect(chart.getByRole("listitem")).toHaveCount(10);
    await expect(chart).toContainText("Leave the solar system12.3 km/s");
    await expect(chart).toContainText("Reach the Sun's surface26.9 km/s");
    await page.screenshot({ path: test.info().outputPath("deltav.png") });
  });
});
