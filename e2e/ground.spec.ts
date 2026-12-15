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
});
