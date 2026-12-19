import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

// T-261 (VN-WEB-009): the printable scale strip in the app, over the shipped ephemeris.

test("VN-WEB-009: the strip for the day shown downloads as an SVG the paper's length, Earth in its place", async ({
  page,
}) => {
  await page.goto("./?t=2026-01-01T00:00:00Z&still=1");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Printable scale strip" }).click();
  const dialog = page.getByRole("dialog", { name: "Printable scale strip" });
  const table = dialog.getByRole("table", { name: "Planets along the strip" });
  // Earth two days before its 2026 perihelion (2026-01-03, 0.98329 AU; US Naval Observatory)
  await expect(table.getByRole("row", { name: /Earth/ })).toContainText("0.983 AU", { timeout: 20_000 });
  await expect(table.getByRole("row", { name: /Neptune/ })).toContainText("273.0 mm");

  await dialog.getByLabel("Paper length").selectOption("420");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Save SVG" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("vastness-strip-2026-01-01-420mm.svg");
  const svg = await readFile((await download.path())!, "utf8");
  expect(svg).toMatch(/ width="420mm" /);
  expect(svg).toContain("on 2026-01-01");
  expect(svg).toContain("NASA/JPL Horizons");
  const cx = (name: string) => Number(svg.match(new RegExp(`data-body="${name}" cx="([\\d.]+)"`))![1]);
  expect(cx("Sun")).toBe(12);
  expect(cx("Neptune")).toBeCloseTo(408, 2);
  // Earth at 0.983 AU of Neptune's ~29.9 AU along 396 mm
  expect(cx("Earth") - 12).toBeGreaterThan(12.5);
  expect(cx("Earth") - 12).toBeLessThan(13.5);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
});
