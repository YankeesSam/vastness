import { expect, test } from "@playwright/test";

// T-129 (VN-EXT-025): the heliosphere and the Oort cloud as shells. Among the planets none is drawn; 670 AU out the
// termination shock, heliopause and bow wave are; 670,000 AU (3.2 pc) out the Oort cloud's edges are drawn too, all
// labelled, with the model comets between them (T-134, VN-EXT-028).

const at = (km: string) =>
  `./?t=2026-12-03T00:00:00Z&cam=10,${km},30,30&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmlse`;

test.describe("Heliosphere and Oort cloud", () => {
  test("VN-EXT-025: shells drawn and labelled once the camera is out past them", async ({ page }) => {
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
    await expect(canvas).not.toHaveAttribute("data-heliosphere", /.*/);

    await page.goto(at("1e11"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-heliosphere", "3", { timeout: 10_000 });
    await expect(labels.getByText("Heliopause · 120 AU")).toBeVisible();
    await expect(canvas).not.toHaveAttribute("data-oort", /.*/); // VN-EXT-028: the comets wait for the cloud's scale
    await page.screenshot({ path: test.info().outputPath("heliosphere-670au.png") });

    await page.goto(at("1e14"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-heliosphere", "5", { timeout: 10_000 });
    await expect(labels.getByText(/^Oort cloud, outer edge/)).toBeVisible();
    // VN-EXT-028: the model comets, as many as the tier allows, labelled as a model
    await expect(canvas).toHaveAttribute("data-oort", /^(3000|8000|20000)$/, { timeout: 10_000 });
    await expect(labels.getByText(/Oort cloud comets \(model, never observed directly\)/)).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("heliosphere-3pc.png") });
    // VN-PRF-002: the comets are one draw call; the whole view stays within the reference budget (docs/TESTBED.md)
    const r = {
      drawCalls: Number(await canvas.getAttribute("data-draw-calls")),
      oort: await canvas.getAttribute("data-oort"),
      quality: await canvas.getAttribute("data-quality"),
    };
    console.log("oort view:", JSON.stringify(r));
    expect(r.drawCalls).toBeGreaterThan(0);
    expect(r.drawCalls).toBeLessThanOrEqual(64);
    expect(errors).toEqual([]);
  });
});
