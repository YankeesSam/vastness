import { expect, test } from "@playwright/test";

// T-108 (VN-EXT-014): the NASA Exoplanet Archive's hosts marked in the star field when the exoplanets layer is on,
// found by search, and their planets listed in the info panel.

const at = (layers: string) =>
  `./?t=2026-12-03T00:00:00Z&cam=10,3e8,30,20&still=1#v=1&t=2026-12-03T00:00:00Z&p=1&l=${layers}`;

test.describe("Exoplanet hosts", () => {
  test("VN-EXT-014: hosts marked with the layer, 51 Peg found and its planet listed", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    const canvas = page.locator("canvas");

    await page.goto(at("bmlse"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).not.toHaveAttribute("data-exohosts", /.*/); // off by default

    await page.goto(at("bmlsex"));
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-exohosts", /^\d{3}$/, { timeout: 10_000 });
    await expect(
      page
        .getByTestId("deep-labels")
        .getByText(/ · \d+ planets?$/)
        .first(),
    ).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("exohosts.png") });

    const search = page.getByRole("searchbox", { name: "Search objects" });
    await search.fill("51 peg");
    await expect(page.getByRole("region", { name: "Exoplanet hosts" }).getByRole("button")).toHaveText(["51 Peg"]);
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "51 Peg" })).toBeVisible();
    const planets = page.getByRole("list", { name: /Planets \(1\)/ });
    await expect(planets).toContainText("51 Peg b: 4.23 days");
    await expect(planets).toContainText("Found 1995 by radial velocity");
    await expect(page.getByLabel("Star facts")).toContainText("From the NASA Exoplanet Archive");
    expect(errors).toEqual([]);
  });
});
