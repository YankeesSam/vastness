import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { openLayers } from "./layers";

// T-069 (VN-ACC-003): the DOM interface meets WCAG 2.2 AA (axe-core) in every theme and with large text.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function audit(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
  expect(summary).toEqual([]);
}

async function menu(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menu").getByText(item, { exact: true }).click();
}

test.describe("accessibility", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  });

  test("VN-ACC-003: axe finds no WCAG 2.2 AA violations in the dark theme, with an object selected", async ({
    page,
  }) => {
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    await audit(page);
  });

  test("VN-ACC-003, VN-UI-003: the Layers popover passes axe on both tabs, and Escape returns to its button", async ({
    page,
  }) => {
    await openLayers(page);
    await audit(page);
    await openLayers(page, "Sky and quality");
    await audit(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Layers" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Layers", exact: true })).toBeFocused();
  });

  test("VN-ACC-003: light and high-contrast themes and large text also pass axe", async ({ page }) => {
    // Four axe audits while a textured Mars fills the view; SwiftShader renders on the CPU (T-062).
    test.slow();
    await page.getByRole("button", { name: "Mars", exact: true }).click();
    await menu(page, "Light");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await audit(page);
    await menu(page, "High contrast");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "contrast");
    await audit(page);
    const before = await page.locator("body").evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
    await menu(page, "Large text");
    await expect(page.locator("html")).toHaveAttribute("data-text", "large");
    const after = await page.locator("body").evaluate((b) => parseFloat(getComputedStyle(b).fontSize));
    expect(after).toBeGreaterThanOrEqual(before * 1.25);
    await audit(page);
    // remembered across a reload (VN-GEN-008)
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "contrast");
    await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  });
});

// VN-UI-006 (T-159): the first-launch welcome card, from an empty profile (the config marks it dismissed elsewhere).
test.describe("welcome card", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("VN-UI-006, VN-ACC-003: a first visit shows the welcome card, which passes axe and is gone after a reload once dismissed", async ({
    page,
  }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    const card = page.getByRole("region", { name: "Welcome to Vastness" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("button", { name: "Take the tour" })).toBeVisible();
    await audit(page);
    await card.getByRole("button", { name: "Explore on my own" }).click();
    await expect(card).toBeHidden();
    await page.reload();
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(page.getByRole("region", { name: "Welcome to Vastness" })).toHaveCount(0);
  });
});
