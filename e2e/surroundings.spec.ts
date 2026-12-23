import { expect, test, type Page } from "@playwright/test";

// What fills the space around the Sun: T-288 (VN-SCN-031) the current sheet, T-289 (VN-SCN-032) dust, T-286
// (VN-SCN-030) the local cloud and bubble, T-290 (VN-SCN-033) the paths in the Galaxy's frame and the speedometer.

const view = (t: string, cam: string, layers: string, rest = "") =>
  `./?t=${t}&cam=${cam}&still=1#v=1&t=${t}&p=1&l=${layers}${rest}`;
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });

test.describe("Around the Sun", () => {
  let errors: string[];
  test.beforeEach(({ page }) => {
    errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" || /shader|WebGL.*(error|invalid)/i.test(m.text())) errors.push(m.text().slice(0, 300));
    });
  });
  test.afterEach(() => expect(errors).toEqual([]));

  test("VN-SCN-031: the current sheet from the Sun's maps, with Earth's crossings", async ({ page }) => {
    test.slow(); // about 0.2 s a frame in SwiftShader here, several times that on CI: one picture a test
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");
    await page.goto(view("2009-04-01T00:00:00Z", "10,3e9,30,20", "bmlo"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-sheet", /.*/);

    await page.goto(view("2009-04-01T00:00:00Z", "10,3e9,30,20", "bmloC"));
    await page.reload(); // only the fragment differs: load it as a link would
    await expect(canvas).toHaveAttribute("data-sheet", "measured", { timeout: 20_000 });
    await expect(labels.getByText("Sun's magnetic sheet", { exact: true })).toBeVisible();
    const tab = page.getByRole("region", { name: "Sun's magnetic sheet" });
    await expect(tab.locator("[data-crossing]").first()).toBeVisible();
    await shot(page, "sheet-inner");
  });

  test("VN-SCN-031: past the last map the current sheet repeats and says so", async ({ page }) => {
    test.slow();
    const canvas = page.locator("canvas");
    await page.goto(view("2026-12-01T00:00:00Z", "10,3e9,30,20", "bmloC"));
    await expect(canvas).toHaveAttribute("data-sheet", "repeated", { timeout: 20_000 });
    await expect(page.getByTestId("deep-labels").getByText("Sun's magnetic sheet (last measured shape)")).toBeVisible();
    const tab = page.getByRole("region", { name: "Sun's magnetic sheet" });
    await expect(tab.getByRole("note")).toContainText("The maps shipped end on 2025-");
  });

  test("VN-SCN-032: the dust cloud and the rings of Earth and Venus", async ({ page }) => {
    test.slow();
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");
    await page.goto(view("2026-06-01T00:00:00Z", "10,6e8,30,50", "bmlo"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-dust", /.*/);
    await page.goto(view("2026-06-01T00:00:00Z", "10,6e8,30,50", "bmloD"));
    await page.reload();
    await expect(canvas).toHaveAttribute("data-dust", "1", { timeout: 20_000 });
    await expect(labels.getByText(/^Earth's dust ring · densest at 1.03 AU/)).toBeVisible();
    await expect(labels.getByText(/^Venus' dust ring/)).toBeVisible();
    await shot(page, "dust-rings");
    await page.goto(view("2026-06-01T00:00:00Z", "10,3e9,30,4", "bmloD"));
    await page.reload();
    await expect(labels.getByText("Zodiacal dust cloud (COBE model)")).toBeVisible({ timeout: 20_000 });
    await shot(page, "dust-side");
  });

  test("VN-SCN-030: the Local Interstellar Cloud, then the Local Bubble and its young clusters", async ({ page }) => {
    test.slow();
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");
    await page.goto(view("2026-06-01T00:00:00Z", "10,3e14,30,20", "bml"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-ism", /.*/);
    await page.goto(view("2026-06-01T00:00:00Z", "10,3e14,30,20", "bmlI"));
    await page.reload();
    await expect(canvas).toHaveAttribute("data-ism", "1,0", { timeout: 20_000 });
    await expect(labels.getByText(/^Local Interstellar Cloud/)).toBeVisible();
    await shot(page, "ism-cloud");
    await page.goto(view("2026-06-01T00:00:00Z", "10,2e16,30,20", "bmlI"));
    await page.reload();
    await expect(canvas).toHaveAttribute("data-ism", /,24$/, { timeout: 20_000 });
    await expect(labels.getByText(/^Local Bubble · about 165 pc/)).toBeVisible();
    await expect(labels.getByText(/^Taurus · /)).toBeVisible();
    await shot(page, "ism-bubble");
  });

  test("VN-SCN-033: the speedometer, and the planets' corkscrew paths in the Galaxy's frame", async ({ page }) => {
    test.slow();
    const canvas = page.locator("canvas");
    await page.goto(view("2026-06-01T00:00:00Z", "399,5e4,30,10", "bmlo", "&s=399"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const speeds = page.getByLabel("Your speeds, one on top of another");
    await expect(speeds.locator('[data-speed="galaxy"]')).toContainText("243 km/s");
    await page.getByRole("button", { name: "Show the planets' corkscrew paths" }).click();
    await expect(canvas).toHaveAttribute("data-path-frame", "0", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-trails-pending", "0", { timeout: 40_000 });
    await page.waitForTimeout(1500);
    await shot(page, "galaxy-paths");
    await expect.poll(() => page.evaluate(() => location.hash), { timeout: 5_000 }).toContain("z=0");
  });
});
