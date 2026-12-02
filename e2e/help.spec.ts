import { expect, test } from "@playwright/test";

test("VN-DOC-004: the Help menu opens the user guide, Escape closes it and focus returns", async ({ page }) => {
  await page.goto("./");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await page.getByRole("menuitem", { name: "User guide" }).click();
  const dialog = page.getByRole("dialog", { name: "Vastness user guide" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Moving around" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: /data sources/i }).first()).toHaveAttribute(
    "href",
    /github\.com\/YankeesSam\/vastness\/blob\/main\/docs\/DATA_SOURCES\.md$/,
  );
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
});
