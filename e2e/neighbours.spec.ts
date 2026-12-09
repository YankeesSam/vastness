import { expect, test } from "@playwright/test";

// T-130 (VN-EXT-026): named neighbour stars. Inside the solar system none is marked; from 3.2 pc above the Sun the
// named stars are ringed and labelled with their distances. T-132 (VN-EXT-027): Gaia BH1 from the farthest camera.
// T-144 (VN-EXT-032): the stars are objects of their own: picked, found by search and flown to, with their facts in the
// info panel, and drawn up close as spheres of their measured size in their temperature's colour.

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
    await expect(canvas).toHaveAttribute("data-neighbours", "40", { timeout: 10_000 });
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

  test("VN-EXT-032: up close Proxima is a sphere of its measured size; a click on it selects it", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    await page.goto("./?t=2026-12-03T00:00:00Z&cam=9000001,600000,30,20&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=bmls");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-star-spheres", "Proxima Centauri", { timeout: 10_000 });
    await page.screenshot({ path: test.info().outputPath("proxima-sphere.png") });
    const box = (await canvas.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole("heading", { name: "Proxima Centauri" })).toBeVisible();
    await expect(page.getByText("Star", { exact: true })).toBeVisible();
    const facts = page.getByLabel("Star facts");
    await expect(facts).toContainText("M5.5Ve");
    await expect(facts).toContainText("4.25 ly (1.30 pc)");
    await expect(facts).toContainText("0.146 R☉");
    await expect(facts).toContainText("2,883 K");
    expect(errors).toEqual([]);
  });

  test("VN-EXT-032: search finds Sirius and the camera flies there, framing the star", async ({ page }) => {
    test.slow();
    await page.goto(`${at("1e14")}`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("sirius");
    await expect(page.getByRole("region", { name: "Neighbour stars" }).getByRole("button")).toHaveText([
      "Sirius",
      "Sirius B",
    ]);
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "Sirius" })).toBeVisible();
    await expect(page.getByLabel("Star facts")).toContainText("A0mA1Va");
    await expect(canvas).toHaveAttribute("data-star-spheres", /Sirius/, { timeout: 15_000 });
    await page.screenshot({ path: test.info().outputPath("sirius-sphere.png") });
  });

  // T-184: binaries as their components
  test("VN-EXT-032: Sirius B, chosen from Sirius's companions, is flown to and drawn beside it", async ({ page }) => {
    test.slow();
    await page.goto(`${at("1e14")}`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("sirius");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "Sirius", exact: true })).toBeVisible();
    const companions = page.getByRole("list", { name: "Companions" });
    await expect(companions).toContainText(/Sirius B: [\d.]+″ at \d+°, [\d.]+ au apart/);
    await companions.getByRole("button", { name: "Sirius B" }).click();
    await expect(page.getByRole("heading", { name: "Sirius B" })).toBeVisible();
    await expect(page.getByLabel("Star facts")).toContainText("DA1.9");
    await expect(page.getByLabel("Star facts")).toContainText("2017ApJ...840...70B");
    await expect(canvas).toHaveAttribute("data-star-spheres", /Sirius B/, { timeout: 15_000 });
    await page.screenshot({ path: test.info().outputPath("sirius-b.png") });
  });

  // T-195: a pair 0.74 au apart, each giant drawn at its paper's radius
  test("VN-EXT-032: Capella Ab, chosen from Capella Aa's companions, is drawn as a giant of its own", async ({
    page,
  }) => {
    test.slow();
    await page.goto(`${at("1e14")}`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("capella aa");
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "Capella Aa" })).toBeVisible();
    const companions = page.getByRole("list", { name: "Companions" });
    await expect(companions).toContainText(/Capella Ab: 0\.0[45]\d+″ at \d+°, 0\.\d+ au apart/);
    await companions.getByRole("button", { name: "Capella Ab" }).click();
    await expect(page.getByRole("heading", { name: "Capella Ab" })).toBeVisible();
    await expect(page.getByLabel("Star facts")).toContainText("2015ApJ...807...26T");
    await expect(canvas).toHaveAttribute("data-star-spheres", /Capella Ab/, { timeout: 15_000 });
    await expect(canvas).toHaveAttribute("data-star-spheres", /Capella Aa/);
    await page.screenshot({ path: test.info().outputPath("capella.png") });
  });
});
