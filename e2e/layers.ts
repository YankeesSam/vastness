import type { Locator, Page } from "@playwright/test";

/** T-152 (VN-UI-003): opens the top bar's Layers popover at a tab; returns the dialog. */
export async function openLayers(page: Page, tab: "Layers" | "Sky and quality" = "Layers"): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name: "Layers" });
  if (!(await dialog.isVisible())) await page.getByRole("button", { name: "Layers", exact: true }).click();
  await dialog.getByRole("tab", { name: tab }).click();
  return dialog;
}
