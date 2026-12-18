import { expect, test } from "@playwright/test";

// T-253 (VN-UI-009): the solar-system walk in the app, over the shipped ephemeris and the browser's geolocation.

test.use({ geolocation: { latitude: 51.5, longitude: 0, accuracy: 5 }, permissions: ["geolocation"] });

test("VN-UI-009: the walk places the planets for the day shown and announces one as the GPS walks past it", async ({
  page,
}) => {
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Solar-system walk" }).click();
  const dialog = page.getByRole("dialog", { name: "Solar-system walk" });
  const table = dialog.getByRole("table", { name: "Planets along the walk" });
  // Earth two days before its 2026 perihelion (2026-01-03, 0.98329 AU; US Naval Observatory)
  await expect(table.getByRole("row", { name: /Earth/ })).toContainText("0.983 AU", { timeout: 20_000 });
  await expect(table.getByRole("row", { name: /Neptune/ })).toContainText("5.00 km");

  await dialog.getByLabel("Neptune at").selectOption("1");
  await dialog.getByRole("button", { name: "Start walking" }).click();
  await expect(dialog.getByText("Walked 0 m")).toBeVisible();
  // Mercury is about 13 m out on a 1 km walk; 20 m north, at a walking pace
  await page.waitForTimeout(2500);
  await page.context().setGeolocation({ latitude: 51.5 + 20 / 111_195, longitude: 0, accuracy: 5 });
  await expect(dialog.getByRole("status")).toContainText("You have reached Mercury");
  await expect(table.getByRole("row", { name: /Mercury/ })).toHaveAttribute("data-passed", "1");
  await dialog.getByRole("button", { name: "Stop" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});
