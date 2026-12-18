import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

// T-249 (VN-SCN-016): the ground view: at noon in New York in June the Sun stands high above the south horizon
// (90 - 40.71 + 23.44 = 72.7 deg); opened from the menu as well as from ?ground=. T-250 (VN-SCN-025): from Apollo 11's
// site Earth is up.

test.describe("Ground view", () => {
  test("VN-SCN-016: the Sun above the south horizon at noon in New York in June", async ({ page }) => {
    test.slow();
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text().slice(0, 200));
    });
    await page.goto("./?t=2026-06-21T16:57:00Z&still=1&ground=40.7128,-74.006");
    const dialog = page.getByRole("dialog", { name: "Sky from New York" });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    const sky = dialog.getByRole("img", { name: /^The sky from New York/ });
    await expect(sky).toHaveAttribute("data-ground-ready", "1", { timeout: 20_000 });
    const alt = Number(await sky.getAttribute("data-sun-alt"));
    const az = Number(await sky.getAttribute("data-sun-az"));
    expect(alt).toBeGreaterThan(72);
    expect(alt).toBeLessThan(73.2);
    expect(Math.abs(az - 180)).toBeLessThan(5);
    await expect(dialog.getByRole("region", { name: "Above the horizon" })).toContainText(/Sun 7\d\.\d° high in the S/);
    await page.screenshot({ path: test.info().outputPath("ground-noon.png") });

    // an hour on, the Sun has moved west of south
    await dialog.getByRole("button", { name: "Forward an hour" }).click();
    await expect.poll(async () => Number(await sky.getAttribute("data-sun-az"))).toBeGreaterThan(200);

    // Escape closes it; the menu opens it again at the same place
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: "Sky from the ground" }).click();
    await expect(page.getByRole("dialog", { name: "Sky from New York" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("VN-SCN-025: standing at Apollo 11's site Earth is up; night sky with constellations", async ({ page }) => {
    test.slow();
    await page.goto("./?t=2026-01-10T00:00:00Z&still=1&ground=40.7128,-74.006");
    const dialog = page.getByRole("dialog", { name: /^Sky from/ });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await dialog.getByLabel("Stand on").selectOption({ label: "the Moon" });
    await dialog.getByLabel("at", { exact: true }).selectOption({ label: "Apollo 11" });
    await expect(page.getByRole("heading", { name: "Sky from Apollo 11 on the Moon" })).toBeVisible();
    await expect(dialog.getByRole("region", { name: "Above the horizon" })).toContainText(/Earth \d+\.\d° high/);
    await dialog.getByRole("checkbox", { name: "Constellations" }).check();
    await dialog.getByRole("button", { name: "Look straight up" }).click();
    await page.screenshot({ path: test.info().outputPath("ground-apollo11.png") });
  });

  test("VN-UI-007: the phone guide follows the phone's orientation, true north from the WMM", async ({ page }) => {
    test.slow();
    // localhost is a secure context, so the sensors are offered here as on the https site; the user allows them
    await page.context().grantPermissions(["accelerometer", "gyroscope", "magnetometer"]);
    await page.goto("./?t=2026-06-21T16:57:00Z&still=1&ground=40.7128,-74.006");
    const dialog = page.getByRole("dialog", { name: "Sky from New York" });
    const sky = dialog.getByRole("img", { name: /^The sky from New York/ });
    await expect(sky).toHaveAttribute("data-ground-ready", "1", { timeout: 20_000 });
    const before = await sky.boundingBox();
    expect(before!.height).toBeGreaterThan(300);
    await dialog.getByRole("button", { name: "Phone guide" }).click();
    const guide = dialog.getByRole("region", { name: "Phone sky guide" });
    await guide.getByRole("button", { name: "Follow my phone" }).click();
    // the phone upright, its back to magnetic north; New York's declination is about 13 deg W. The listener attaches
    // in an effect after "following" renders, which on a slow runner is after a single dispatch: send it until seen.
    await expect(guide).toContainText(/Declination 1\d\.\d° W/);
    await expect
      .poll(async () => {
        await page.evaluate(() => {
          for (const type of ["deviceorientationabsolute", "deviceorientation"]) {
            const e = new Event(type);
            Object.assign(e, { alpha: 0, beta: 90, gamma: 0, absolute: true });
            window.dispatchEvent(e);
          }
        });
        return Number((await sky.getAttribute("data-look"))!.split(",")[0]);
      })
      .toBeGreaterThan(340);
    const [az, alt] = (await sky.getAttribute("data-look"))!.split(",").map(Number);
    expect(az).toBeLessThan(350);
    expect(Math.abs(alt!)).toBeLessThan(0.5);
    // the Sun is behind: guide to it
    await guide.getByLabel(/Guide me to/).selectOption({ label: "Sun" });
    await expect(page.locator("[data-guide-arrow='10']")).toContainText(/Sun: turn \d+°/);
    expect((await sky.boundingBox())!.height).toBeCloseTo(before!.height, 0);
    await page.screenshot({ path: test.info().outputPath("ground-phone-guide.png") });
  });

  test("VN-INF-022: satellite passes over the place, and Show points the sky at one", async ({ page }) => {
    test.slow();
    // a day after the shipped ISS elements (D-037: not a fixed date, so refreshing the elements keeps this green)
    const sats = JSON.parse(readFileSync("data/satellites.json", "utf8")) as {
      satellites: Array<{ norad: number; epoch: string }>;
    };
    const epoch = Date.parse(sats.satellites.find((s) => s.norad === 25544)!.epoch);
    const t = new Date(epoch + 86400e3).toISOString().slice(0, 19) + "Z";
    await page.goto(`./?t=${t}&still=1&ground=40.7128,-74.006`);
    const dialog = page.getByRole("dialog", { name: "Sky from New York" });
    const sky = dialog.getByRole("img", { name: /^The sky from New York/ });
    await expect(sky).toHaveAttribute("data-ground-ready", "1", { timeout: 20_000 });
    await dialog.getByRole("button", { name: "Satellite passes" }).click();
    await dialog.getByRole("checkbox", { name: /Only passes you can see/ }).uncheck();
    const table = dialog.getByRole("table", { name: "Passes" });
    // the ISS alone passes over New York four to six times a day
    await expect(table.locator("tr[data-pass='25544']").nth(8)).toBeVisible({ timeout: 20_000 });
    const first = table.locator("tbody tr").first();
    const highest = (await first.locator("td").nth(1).textContent())!;
    const alt = Number(/ (\d+)° /.exec(highest)![1]);
    await first.getByRole("button", { name: /^Show / }).click();
    await expect.poll(async () => Number((await sky.getAttribute("data-look"))!.split(",")[1])).toBeCloseTo(alt, -0.5);
    await page.screenshot({ path: test.info().outputPath("ground-passes.png") });
  });
});
