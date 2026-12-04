import { expect, test } from "@playwright/test";

// T-067 (VN-ACC-001): every action reachable from the keyboard; the shortcuts listed in a help dialog.

test.describe("keyboard", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("./");
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  });

  test("VN-ACC-001: search, fly, follow, release, play/pause and help without a mouse", async ({ page }) => {
    const canvas = page.locator("canvas");
    await page.keyboard.press("/");
    await expect(page.getByRole("combobox", { name: "Search objects" })).toBeFocused();
    await page.keyboard.type("Mars");
    await page.keyboard.press("Enter");
    await expect(canvas).toHaveAttribute("data-follow", "499", { timeout: 6000 });
    // VN-ACC-002: the arrival is announced politely; the view has a text alternative
    const region = page.getByRole("status", { name: "Announcements" });
    await expect(region).toHaveText("Arrived at Mars, following it.", { timeout: 3000 });
    await expect(page.getByRole("img", { name: /following Mars/ })).toHaveCount(1);

    await page.getByRole("combobox", { name: "Search objects" }).blur();
    await page.keyboard.press("Escape");
    await expect(canvas).toHaveAttribute("data-follow", "");
    await page.keyboard.press("f");
    await expect(canvas).toHaveAttribute("data-follow", "499", { timeout: 6000 });

    const playButton = page.getByRole("group", { name: "Playback" }).getByRole("button", { name: /^(Play|Pause)$/ });
    const label = await playButton.getAttribute("aria-label");
    await page.keyboard.press("Space");
    await expect(playButton).not.toHaveAttribute("aria-label", label!);

    await page.keyboard.press("?");
    const dialog = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(canvas).toHaveAttribute("data-follow", "499"); // Escape closed the dialog only
  });

  test("VN-ACC-001: Tab reaches the top bar, side panel and time bar", async ({ page }) => {
    const seen = new Set<string>();
    // as many presses as the page has focusable elements: the side panel lists every object (comets and dwarf planets
    // since T-107, T-084; the exoplanet hosts since T-108)
    const stops = await page.evaluate(
      () => document.querySelectorAll("button, input, select, textarea, a[href], [tabindex]").length,
    );
    for (let i = 0; i < stops + 10; i++) {
      await page.keyboard.press("Tab");
      const where = await page.evaluate(() => {
        const a = document.activeElement;
        if (!a) return "";
        if (a.closest("header")) return "top";
        if (a.closest("aside")) return "side";
        if (a.closest("footer")) return "time";
        return "";
      });
      if (where) seen.add(where);
      if (seen.size === 3) break;
    }
    expect([...seen].sort()).toEqual(["side", "time", "top"]);
  });

  test("VN-ACC-001 (D-027): the ⋮ menu by keyboard; Escape closes it and keeps the follow", async ({ page }) => {
    const canvas = page.locator("canvas");
    await page.keyboard.press("/");
    await page.keyboard.type("Mars");
    await page.keyboard.press("Enter");
    await expect(canvas).toHaveAttribute("data-follow", "499", { timeout: 6000 });
    const menuButton = page.getByRole("button", { name: "Menu" });
    await menuButton.focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu", { name: "Menu" });
    const items = menu.locator("[role^=menuitem]");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(menuButton).toBeFocused();
    await expect(canvas).toHaveAttribute("data-follow", "499");
    await menuButton.click();
    await expect(menu).toBeVisible();
    await canvas.click({ position: { x: 600, y: 400 } });
    await expect(menu).toBeHidden();
  });

  test("VN-CAT-003 (D-028): searching brings the matches into view in a scrolled side panel", async ({ page }) => {
    const panel = page.locator("#side-panel");
    await panel.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await page.getByRole("combobox", { name: "Search objects" }).fill("mars");
    const first = page.locator("#object-list").getByRole("button", { name: "Mars", exact: true });
    await expect(first).toBeInViewport();
  });

  test("T-153 VN-ACC-001, VN-ACC-002: the search combobox by keyboard, and skip links", async ({ page }) => {
    const canvas = page.locator("canvas");
    await page.keyboard.press("/");
    const box = page.getByRole("combobox", { name: "Search objects" });
    await page.keyboard.type("sat");
    await expect(box).toHaveAttribute("aria-expanded", "true");
    const list = page.getByRole("listbox", { name: "Search results" });
    await expect(list).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: /match/ })).toHaveText(/^\d+ match(es)?$/);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    const id = await box.getAttribute("aria-activedescendant");
    const second = list.getByRole("option").nth(1);
    await expect(second).toHaveAttribute("id", id!);
    await expect(second).toHaveAttribute("aria-selected", "true");
    const name = (await second.locator("span").first().textContent())!;
    await page.keyboard.press("Enter");
    await expect(list).toBeHidden();
    await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
    await expect(canvas).toHaveAttribute("data-scene-ready", "1");
  });

  test("T-153 VN-ACC-001: skip links are the first Tab stops and move focus to the view and the time bar", async ({
    page,
  }) => {
    await page.keyboard.press("Tab");
    const skipView = page.getByRole("link", { name: "Skip to the view" });
    await expect(skipView).toBeFocused();
    await expect(skipView).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#view")).toBeFocused();
    await page.reload();
    await expect(page.locator("canvas")).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to the time bar" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("contentinfo", { name: "Time" })).toBeFocused();
  });
});
