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

// D-018: every menu dialog closes by its Close button, by Escape and by a click on the backdrop, and stays closed
const MENU_DIALOGS = [
  { item: "User guide", dialog: "Vastness user guide" },
  { item: "Keyboard shortcuts", dialog: "Keyboard shortcuts" },
  { item: "About Vastness", dialog: "About Vastness" },
];
for (const { item, dialog: name } of MENU_DIALOGS) {
  for (const how of ["Close", "Escape", "backdrop"] as const) {
    test(`VN-UI-001: the ${item} menu dialog closes by ${how}`, async ({ page }) => {
      await page.goto("./");
      await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("menuitem", { name: item }).click();
      const dialog = page.getByRole("dialog", { name });
      await expect(dialog).toBeVisible();
      if (how === "Close") await dialog.getByRole("button", { name: "Close" }).click();
      else if (how === "Escape") await page.keyboard.press("Escape");
      else await page.mouse.click(5, 400); // the backdrop beside the dialog
      await expect(dialog).toBeHidden();
      await page.waitForTimeout(300); // nothing reopens it
      await expect(dialog).toBeHidden();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    });
  }
}
