import { expect, test } from "@playwright/test";

// T-040 (VN-EPH-007, VN-CAT-006), T-041 (VN-CAT-004), T-042 (VN-CAT-003): spacecraft markers and trails from the
// generated ephemerides, the out-of-coverage reason, and the searchable object list.

test.describe("spacecraft", () => {
  test("VN-CAT-006, VN-CAT-004: at 2026 the heliocentric fleet has markers and trails", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto("./?t=2026-01-01T00:00:00Z");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // Voyager 1 and 2, New Horizons, Parker, Europa Clipper, JUICE, Lucy, Psyche, OSIRIS-APEX, JWST; and the
    // orbiters (T-089): Juno, CAPSTONE and, over its whole mission (T-097), LRO;
    // Pioneer 10 and 11 still coasting (T-085). Galileo (into Jupiter 2003),
    // Cassini (into Saturn 2017) and Rosetta (onto 67P 2016) are not drawn. T-238: Solar Orbiter, BepiColombo,
    // Hayabusa2, Hera, Ulysses (coasting), MRO, MAVEN (to 2026-03-01) and Mars Express; not DART, Dawn, MESSENGER,
    // Tianwen-1 (cruise only) or Artemis I Orion. T-244: the Tesla Roadster (hardware, drawn as a craft, to 2090); the
    // historic missions and the other hardware have spans that end long before 2026.
    await expect(canvas).toHaveAttribute("data-spacecraft", "24");
    // VN-CAT-007: every satellite has been launched by 2026; their elements are from November 2026, more than 14 days
    // away, so all 13 are on illustrative orbits.
    await expect(canvas).toHaveAttribute("data-satellites", "13");
    const illustrative = /^International Space Station(,[^,]+){12}$/;
    await expect(canvas).toHaveAttribute("data-illustrative", illustrative, { timeout: 10_000 });
    await expect(canvas).toHaveAttribute("data-trails", "24", { timeout: 15_000 }); // no trail on an illustrative orbit
    expect(errors).toEqual([]);
  });

  test("VN-CAT-003: typing a name and Enter selects the spacecraft and flies to it", async ({ page }) => {
    await page.goto("./?t=2026-01-01T00:00:00Z");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("webb");
    await expect(page.getByRole("region", { name: "Spacecraft" }).getByRole("button")).toHaveText([
      "James Webb Space Telescope",
    ]);
    await search.press("Enter");
    await expect(page.getByRole("heading", { name: "James Webb Space Telescope" })).toBeVisible();
    await expect(page.getByText("Distance from Earth")).toBeVisible();
  });

  test("VN-EPH-007: before launch the spacecraft is not drawn and the panel says why", async ({ page }) => {
    await page.goto("./?t=2000-01-01T00:00:00Z");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-spacecraft", "7"); // the Voyagers, the Pioneers, Galileo (T-085), Cassini (T-113) and Ulysses (T-238)
    // VN-CAT-007: of the satellites, only the ISS and Hubble were in orbit, both on illustrative orbits.
    await expect(canvas).toHaveAttribute("data-satellites", "2");
    // T-153: the Spacecraft group is closed at first
    await page.getByRole("button", { name: /^Spacecraft \d+$/ }).click();
    await page.getByRole("button", { name: "James Webb Space Telescope" }).click();
    await expect(page.getByTestId("no-position")).toHaveText(
      "James Webb Space Telescope has not launched yet at this time (launch 2021-12-25).",
    );
  });

  test("VN-CAT-009: the W-048 missions are listed by state, and selecting one draws it", async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2026-01-01T00:00:00Z");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.getByRole("button", { name: /^Spacecraft \d+$/ }).click();
    const list = page.getByRole("region", { name: "Spacecraft" });
    await expect(list.getByRole("heading", { level: 4 })).toHaveText(["Operating", "Ended", "Unclear"]);
    // T-239: no model with stated terms for Solar Orbiter or BepiColombo: drawn with the generic one
    for (const name of ["Solar Orbiter", "BepiColombo"]) {
      await list.getByRole("button", { name, exact: true }).click();
      await expect(page.getByRole("heading", { name })).toBeVisible();
      await expect(page.getByText("Distance from Earth")).toBeVisible();
      await expect(canvas).toHaveAttribute("data-models", name, { timeout: 20_000 });
    }
    await expect(canvas).toHaveAttribute("data-real-models", "");
    // MRO has a NASA 3D Resources model (MAVEN's, near it at Mars, loads too)
    await list.getByRole("button", { name: "Mars Reconnaissance Orbiter", exact: true }).click();
    await expect(canvas).toHaveAttribute("data-real-models", /(^|,)Mars Reconnaissance Orbiter(,|$)/, {
      timeout: 20_000,
    });
    // Artemis I Orion flew 2022-11-16 to 2022-12-11, listed as ended
    await page.goto("./?t=2022-11-25T00:00:00Z");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(page.getByRole("button", { name: /^Spacecraft \d+$/ })).toHaveAttribute("aria-expanded", "true"); // kept open
    await list.getByRole("button", { name: "Artemis I Orion", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Artemis I Orion" })).toBeVisible();
    await expect(page.getByText("Distance from Earth")).toBeVisible();
    await expect(canvas).toHaveAttribute("data-models", "Artemis I Orion", { timeout: 20_000 });
    expect(errors).toEqual([]);
  });
});
