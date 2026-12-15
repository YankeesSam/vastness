import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

// T-094 (VN-CAT-007): the Earth satellite layer: SGP4 from the build's GP elements, markers and labels near Earth
// only, the element epoch and its age in the panel, and an illustrative orbit beyond 14 days from the epoch.

// D-037: times from the shipped elements' epoch, so the spec holds after each weekly refresh of data/satellites.json
const data = JSON.parse(readFileSync(new URL("../data/satellites.json", import.meta.url), "utf8")) as {
  satellites: { id: number; epoch: string }[];
};
const ISS_EPOCH = data.satellites.find((s) => s.id === -125544)!.epoch;
const iso = (ms: number): string => `${new Date(ms).toISOString().slice(0, 19)}Z`;
/** 1 h 21 min after the ISS epoch (shown as "1 h before the time shown"). */
const NEAR = iso(Date.parse(ISS_EPOCH) + 81 * 60_000);
/** 67 days after: every satellite on its illustrative orbit. */
const FAR = iso(Date.parse(ISS_EPOCH) + 67 * 86_400_000);

test.describe("Earth satellites", () => {
  test("VN-CAT-007: near Earth at the element epoch the satellites are drawn exactly and the panel shows the epoch", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`./?t=${NEAR}&cam=399,60000,30,25`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-satellites", "13");
    // Some are behind Earth or give way to higher-priority labels; geostationary ones are always in view here.
    await expect(canvas).toHaveAttribute("data-labels", /GOES-1[89]/);
    await expect(canvas).not.toHaveAttribute("data-illustrative", /International Space Station|GOES/);
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("iss");
    await expect(page.getByRole("region", { name: "Earth satellites" }).getByRole("button")).toHaveText([
      "International Space Station",
    ]);
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "International Space Station" })).toBeVisible();
    await expect(page.getByText("Earth satellite", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Orbital elements")).toContainText(
      `${ISS_EPOCH.slice(0, 16).replace("T", " ")} UTC, 1 h before the time shown`,
    );
    await expect(page.getByText("Distance from Earth")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("VN-CAT-007: from far out no satellite is labelled", async ({ page }) => {
    await page.goto(`./?t=${NEAR}&cam=10,6e8,0,35`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-labels", /Earth/);
    await expect(canvas).not.toHaveAttribute("data-labels", /Hubble|Starlink|GOES|International Space Station/);
  });

  test("VN-CAT-007, VN-EPH-011: beyond 14 days from the elements a satellite is on a labelled illustrative orbit", async ({
    page,
  }) => {
    await page.goto(`./?t=${FAR}&cam=399,60000,30,25`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-illustrative", /International Space Station/);
    await page.getByRole("combobox", { name: "Search objects" }).fill("hubble");
    await page.getByRole("combobox", { name: "Search objects" }).press("Enter");
    await expect(page.getByTestId("no-position")).toContainText(
      /more than 14 days from Hubble Space Telescope's orbital elements \(epoch \d{4}-\d\d-\d\d\)/,
    );
    await expect(page.getByTestId("no-position")).toContainText("illustrative orbit");
  });

  test("VN-CAT-008: near the ISS it is drawn as its NASA model at true size; the panel says which model", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`./?t=${NEAR}&cam=-125544,0.3,30,20`);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-models", /International Space Station/, { timeout: 10_000 });
    await page.screenshot({ path: test.info().outputPath("iss-model.png") });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("iss");
    await search.press("Enter");
    await expect(page.locator("[data-size]")).toContainText("109 m");
    // T-142: its own NASA model replaces the generic one once loaded; a satellite without one stays generic
    await expect(canvas).toHaveAttribute("data-real-models", /International Space Station/, { timeout: 20_000 });
    await expect(page.locator("[data-model]")).toContainText("Its own model from NASA 3D Resources");
    await search.fill("starlink-3060");
    await search.press("Enter");
    await expect(page.locator("[data-model]")).toContainText("Generic satellite model");
    await search.fill("landsat 9");
    await search.press("Enter");
    await expect(page.locator("[data-model]")).toContainText("Landsat 8's model, standing in for Landsat 9");
    expect(errors).toEqual([]);
  });
});
