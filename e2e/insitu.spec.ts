import { expect, test } from "@playwright/test";

// T-109 (VN-EXT-013): Voyager 1's measurements around the heliopause in the info panel.

test.describe("measured on board", () => {
  test("VN-EXT-013: Voyager 1 on 2012-08-25 shows the field and protons with the heliopause marked", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const files: string[] = [];
    page.on("request", (r) => {
      const m = r.url().match(/\/insitu\/(.+)$/);
      if (m) files.push(m[1]!);
    });
    await page.goto("./?t=2012-08-25T12:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    expect(files).toEqual([]); // nothing until a spacecraft with measurements is chosen
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("voyager 1");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Measured on board" });
    await expect(region).toContainText(/Magnetic field strength: 0\.\d+ nT, daily mean of 2012-08-25/);
    await expect(region).toContainText("2012-08-25: Heliopause: Voyager 1 enters interstellar space");
    await expect(region.getByRole("img")).toHaveCount(2); // field and LECP protons; V1's plasma instrument failed in 1980
    await expect(region).toContainText("Solar wind speed: no measurements in view");
    await region.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("insitu-voyager-1.png") });
    expect(files).toEqual(["voyager-1.json"]);
    expect(errors).toEqual([]);
  });

  test("VN-EXT-013: Galileo at Ganymede (T-117, T-135): the Jupiter survey from NASA PDS PPI, credited to PDS PPI", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=1996-06-27T06:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("galileo");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Measured on board" });
    await expect(region).toContainText(/Magnetic field strength \(log scale\): [\d.]+ nT, 6-hour mean from 1996-06-27/);
    await expect(region.getByRole("img")).toHaveCount(1);
    await expect(region).toContainText("NASA Planetary Data System, Planetary Plasma Interactions node");
    await expect(region).toContainText("1996-06-27: First Ganymede flyby");
    await expect(region).toContainText("doi:10.17189/fq45-wv97 (Jupiter)");
    await expect(region).toContainText(
      "datasets urn:nasa:pds:galileo-mag-prejup-calibrated:data-cruise-avg-rtn, urn:nasa:pds:galileo-mag-jup-calibrated:data-magspheric-survey",
    );
    expect(errors).toEqual([]);
  });

  test("VN-EXT-013: Juno at its first perijove (T-133): the magnetometer through CDPP AMDA, credited to PDS and AMDA", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("./?t=2016-08-27T12:00:00Z&still=1");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const search = page.getByRole("combobox", { name: "Search objects" });
    await search.fill("juno");
    await search.press("Enter");
    const region = page.getByRole("region", { name: "Measured on board" });
    await expect(region).toContainText(
      /Magnetic field strength \(log scale\): [\d,.]+ nT, 6-hour mean from 2016-08-27/,
    );
    await expect(region).toContainText("2016-08-27: First close pass over Jupiter's cloud tops");
    await expect(region).toContainText("JNO-J-3-FGM-CAL-V1.0");
    await expect(region).toContainText("Data from CDPP AMDA (IRAP, CNES)");
    expect(errors).toEqual([]);
  });
});
