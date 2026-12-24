import { expect, test } from "@playwright/test";

// T-281 (VN-UI-011): ambient mode: no interface, a slow camera, a caption, and any input leaves.

const T = "t=2026-11-28T00:00:00Z";

test("VN-UI-011: ?ambient=1 hides the interface, turns slowly about the Sun, moves on, and a key brings it back", async ({
  page,
}) => {
  test.slow(); // it waits out one stop (24 s)
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`./?${T}&ambient=1`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  const ambient = page.getByTestId("ambient");
  await expect(ambient).toContainText("The Sun", { timeout: 20_000 });
  await expect(page.getByRole("banner")).toBeHidden();
  await expect(page.getByRole("button", { name: "Menu" })).toBeHidden();
  await expect(page.locator("#side-panel")).toBeHidden();
  await expect(page.locator("footer")).toBeHidden();
  await expect(canvas).toHaveAttribute("data-follow", "10", { timeout: 20_000 });
  await page.screenshot({ path: test.info().outputPath("ambient.png") });
  // with nothing touched, on to the next
  await expect(ambient).not.toHaveAttribute("data-stop", "sun", { timeout: 45_000 });
  await expect(ambient.locator("strong")).not.toBeEmpty();
  await page.waitForTimeout(12_000);
  await page.screenshot({ path: test.info().outputPath("ambient-2.png") });

  // the key that leaves does nothing else: Space would have paused
  await page.keyboard.press("Space");
  await expect(ambient).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("VN-UI-011: from the menu; it keeps the selection and layers for afterwards, and moving the pointer leaves", async ({
  page,
}) => {
  await page.goto(`./?${T}&still=1`);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
  await page.getByRole("button", { name: "Mars", exact: true }).click();
  const panel = page.getByRole("heading", { name: "Mars" });
  await expect(panel).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menuitem", { name: "Ambient mode" }).click();
  const ambient = page.getByTestId("ambient");
  await expect(ambient).toContainText("The Sun", { timeout: 20_000 });
  await expect(panel).toBeHidden();
  await page.waitForTimeout(1600);
  await page.mouse.move(300, 300);
  await page.mouse.move(400, 360, { steps: 4 });
  await expect(ambient).toHaveCount(0);
  await expect(panel).toBeVisible();
  await expect(page.getByRole("tab", { name: "Space weather" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toBeFocused();
});
