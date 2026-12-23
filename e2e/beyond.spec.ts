import { expect, test } from "@playwright/test";

// T-284, T-285, T-291 (VN-SCN-028, VN-SCN-029, VN-SCL-009): the layer beyond the solar system, off by default; and
// T-293 (VN-INF-026): the emptiness meter.

const at = (km: string, layers: string, target = 10) =>
  `./?t=2026-12-03T00:00:00Z&cam=${target},${km},30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=${layers}`;

test.describe("Beyond the solar system", () => {
  test("VN-SCN-028, VN-SCN-029, VN-SCL-009: probes' futures, passing stars and the lens", async ({ page }) => {
    test.slow(); // three full pages in SwiftShader
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");

    await page.goto(at("1.5e14", "bmls"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-beyond", /.*/);

    await page.goto(at("1.5e14", "bmlB"));
    await page.reload(); // only the fragment and layers differ: load it as a link would
    await expect(canvas).toHaveAttribute("data-beyond", "5,9,2,1", { timeout: 20_000 });
    await expect(labels.getByText(/^Voyager 1 in 100,000 years/)).toBeVisible();
    await expect(labels.getByText(/^Scholz's star · 52,000 AU/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("beyond-5pc.png") });

    const tab = page.getByRole("region", { name: "Beyond the solar system" });
    await expect(tab.getByText("Gliese 445: 1.9 light-years away, about the year 46,000")).toBeVisible();
    await tab.getByLabel("Star the lens looks at").selectOption({ label: "Vega" });
    await tab.getByRole("button", { name: "Show the focal line" }).click();
    await expect(labels.getByText(/^Sun's gravitational lens for Vega · focus from 548 AU/)).toBeVisible({
      timeout: 20_000,
    });
    await expect(labels.getByText("Voyager 1 at 548 AU")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("lens.png") });
    expect(errors).toEqual([]);
  });

  test("VN-INF-026: the emptiness meter reads the solar wind near Earth and the interstellar gas far out", async ({
    page,
  }) => {
    const meter = page.locator("[data-emptiness]");
    await page.goto(at("1e6", "bml", 399));
    await expect(meter).toHaveAttribute("data-emptiness", "wind", { timeout: 20_000 });
    await meter.locator("summary").click();
    await expect(meter.getByText(/times fewer than air at sea level/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("emptiness.png") });
    await page.goto(at("1e12", "bml"));
    await page.reload();
    await expect(meter).toHaveAttribute("data-emptiness", "interstellar", { timeout: 20_000 });
    await expect(meter.locator("summary")).toHaveText("Around the camera 0.1 per cm³");
  });
});
