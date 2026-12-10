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
});
