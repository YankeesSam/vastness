import { expect, test } from "@playwright/test";
import { openLayers } from "./layers";

// T-217 (VN-SCN-011): the Lagrange points and Hill spheres layer. Off by default. Near Earth it marks and labels the
// Sun-Earth and Earth-Moon points and rings Earth's and the Moon's Hill spheres; from the outer solar system the
// Earth-Moon points and Sun-Earth L1 and L2 (a few pixels from Earth) are left out and Jupiter's Trojan points are labelled.

const T = "2026-06-01T00:00:00Z";
const view = (cam: string, layers = "bodies,markers,labels,gravity") => `./?t=${T}&still=1&cam=${cam}&layers=${layers}`;

test.describe("Lagrange points and Hill spheres", () => {
  test("VN-SCN-011: points and rings near Earth, Trojan points from afar", async ({ page }) => {
    test.slow(); // four full pages in SwiftShader
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const canvas = page.locator("canvas");
    const labels = page.getByTestId("deep-labels");

    await page.goto(`./?t=${T}&still=1&cam=399,8e6,0,60`);
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-lagrange", /.*/);

    await page.goto(view("399,8e6,0,60"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-lagrange", "12", { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-hill", /(^|,)Earth(,|$)/);
    await expect(canvas).toHaveAttribute("data-hill", /(^|,)Moon(,|$)/);
    await expect(labels.getByText("Sun-Earth L1")).toBeVisible();
    await expect(labels.getByText("Sun-Earth L2")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("gravity-earth.png") });

    // closer in, the Earth-Moon points stand apart from the Moon's and its orbiters' labels
    await page.goto(view("399,1.6e6,0,90"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(labels.getByText("Earth-Moon L4")).toBeVisible({ timeout: 10_000 });
    await expect(labels.getByText("Earth-Moon L5")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("gravity-moon.png") });

    await page.goto(view("10,2e9,0,60"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // Sun-Earth L3, L4, L5 and Sun-Jupiter L4, L5; L1 and L2 would sit on Earth
    await expect(canvas).toHaveAttribute("data-lagrange", "5", { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-hill", /(^|,)Jupiter(,|$)/);
    await expect(labels.getByText("Sun-Jupiter L4")).toBeVisible();
    await expect(labels.getByText("Sun-Jupiter L5")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("gravity-outer.png") });
    expect(errors).toEqual([]);
  });

  test("VN-SCN-011: the layer switch is in the Layers popover and a shared link keeps it", async ({ page }) => {
    await page.goto(`./?t=${T}&still=1#v=1&t=${T}&p=1&l=bmlp`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-lagrange", /^\d+$/, { timeout: 10_000 });
    const box = (await openLayers(page)).getByRole("checkbox", { name: "Lagrange points and Hill spheres" });
    await expect(box).toBeChecked();
    await box.uncheck();
    await expect(canvas).not.toHaveAttribute("data-lagrange", /.*/);
  });
});
