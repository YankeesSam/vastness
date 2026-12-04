import { expect, test } from "@playwright/test";

// T-130 (VN-EXT-026): named neighbour stars. Inside the solar system none is marked; from 3.2 pc above the Sun the
// named stars are ringed and labelled with their distances. T-132 (VN-EXT-027): Gaia BH1 from the farthest camera.

const at = (km: string) => `./?t=2026-12-03T00:00:00Z&cam=10,${km},30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmls`;

test.describe("Named neighbour stars and Gaia BH1", () => {
  test("VN-EXT-026: marked and labelled with their distances once the camera has left the solar system", async ({
    page,
  }) => {
    test.slow(); // three full pages in SwiftShader
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200)); // a shader that does not compile
    });
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");

    await page.goto(at("1e9"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-neighbours", /.*/);

    await page.goto(at("1e14"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-neighbours", "31", { timeout: 10_000 });
    await expect(labels.getByText(/^[A-Z].* · [\d.]+ ly \([\d.]+ pc\)$/).first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("neighbours-3pc.png") });

    await page.goto(at("4e14"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(labels.getByText("Sirius · 8.60 ly (2.64 pc)")).toBeVisible({ timeout: 10_000 });
    await page.screenshot({ path: test.info().outputPath("neighbours-13pc.png") });

    // T-132 (VN-EXT-027): from the farthest camera (970 pc) Gaia BH1 is always in view, marked and labelled
    await page.goto(at("3e16"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-blackholes", "1", { timeout: 10_000 });
    await expect(labels.getByText("Gaia BH1 · black hole · 1,580 ly (483 pc)")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("figure", { name: "Scale" }).getByTitle("Gaia BH1")).toBeAttached();
    await page.screenshot({ path: test.info().outputPath("gaia-bh1-970pc.png") });
    expect(errors).toEqual([]);
  });
});
