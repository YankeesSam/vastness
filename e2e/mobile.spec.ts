import { expect, test, type CDPSession, type Page } from "@playwright/test";

// T-074 (VN-PRF-005): touch on a phone-sized screen: one finger orbits, two fingers pinch-zoom and pan, a tap
// selects, and under 768 px the side panel is a bottom sheet. Touches go through CDP Input.dispatchTouchEvent, so
// the page sees real touch pointers. Reference view: Earth from 1.2 million km, time paused.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

const VIEW = "./?t=2026-01-01T00:00:00Z&still=1&cam=399,1.2e6,30,25";

type Point = { x: number; y: number };

async function touch(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) {
  await cdp.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })),
  });
}

/** Moves the fingers from `from` to `to` in steps. */
async function gesture(cdp: CDPSession, from: Point[], to: Point[], steps = 8) {
  await touch(cdp, "touchStart", from);
  for (let k = 1; k <= steps; k++) {
    const at = from.map((p, i) => ({
      x: p.x + ((to[i]!.x - p.x) * k) / steps,
      y: p.y + ((to[i]!.y - p.y) * k) / steps,
    }));
    await touch(cdp, "touchMove", at);
  }
  await touch(cdp, "touchEnd", []);
}

async function open(page: Page) {
  await page.goto(VIEW);
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 30_000 });
  await expect(canvas).toHaveAttribute("data-follow", "399");
  const cdp = await page.context().newCDPSession(page);
  const box = (await canvas.boundingBox())!;
  // T-151 (D-025): the followed object sits in the centre of the area the bars leave free
  // the shift follows the bars' measured size, which settles a few frames after the scene is ready: wait until it
  // is the one the top bar and the time bar give (the side sheet is closed)
  const expected = () =>
    page.evaluate(() => {
      const top = document.querySelector("header")!.getBoundingClientRect().bottom;
      const bottom = innerHeight - document.querySelector("footer")!.getBoundingClientRect().top;
      return `0,${-Math.round(-(top - bottom) / 2)}`;
    });
  let shift = "";
  await expect
    .poll(
      async () => {
        shift = (await canvas.getAttribute("data-view-shift")) ?? "0,0";
        return shift === (await expected());
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const [sx, sy] = shift.split(",").map(Number);
  return { canvas, cdp, centre: { x: box.x + box.width / 2 + sx!, y: box.y + box.height / 2 + sy! } };
}

/** The camera azimuth in degrees from the URL fragment (c=target,distance,azimuth,elevation). */
async function azimuth(page: Page): Promise<number> {
  const hash = await page.evaluate(() => location.hash);
  const c = /[#&]c=([^&]*)/.exec(hash)?.[1]?.split(",");
  return Number(c?.[2]);
}

test("VN-PRF-005: under 768 px the side panel is a closed bottom sheet that opens over the view", async ({ page }) => {
  await open(page);
  const panel = page.locator("#side-panel");
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Side panel" }).click();
  await expect(panel).toBeVisible();
  const sheet = (await panel.boundingBox())!;
  const bar = (await page.getByRole("contentinfo", { name: "Time" }).boundingBox())!;
  expect(sheet.width).toBeGreaterThan(380); // full width
  expect(sheet.height).toBeLessThanOrEqual(844 * 0.55 + 1);
  expect(Math.abs(sheet.y + sheet.height - bar.y)).toBeLessThanOrEqual(1); // sits on the time bar
  // nothing in the top bar runs off the screen
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(390);
});

test("VN-PRF-005: one finger orbits, keeping the distance and the followed object", async ({ page }) => {
  const { canvas, cdp, centre } = await open(page);
  await expect.poll(() => azimuth(page)).not.toBeNaN();
  const az0 = await azimuth(page);
  const d0 = await canvas.getAttribute("data-camera-distance");
  await gesture(cdp, [{ x: centre.x - 80, y: centre.y }], [{ x: centre.x + 80, y: centre.y }]);
  await expect.poll(() => azimuth(page)).not.toBe(az0);
  await expect(canvas).toHaveAttribute("data-camera-distance", d0!);
  await expect(canvas).toHaveAttribute("data-follow", "399");
});

test("VN-PRF-005: two fingers pinch to zoom in and out, and do not select", async ({ page }) => {
  const { canvas, cdp, centre } = await open(page);
  const distance = async () => Number(await canvas.getAttribute("data-camera-distance"));
  const d0 = await distance();
  const c = centre;
  // fingers apart: zoom in. The first finger rests on Earth, so lifting it would be a tap if the pinch did not
  // cancel it.
  await gesture(cdp, [c, { x: c.x + 40, y: c.y }], [c, { x: c.x + 160, y: c.y }]);
  await expect.poll(distance).toBeLessThan(d0 * 0.6);
  const d1 = await distance();
  // fingers together: zoom out
  await gesture(
    cdp,
    [
      { x: c.x - 120, y: c.y },
      { x: c.x + 120, y: c.y },
    ],
    [
      { x: c.x - 40, y: c.y },
      { x: c.x + 40, y: c.y },
    ],
  );
  await expect.poll(distance).toBeGreaterThan(d1 * 1.6);
  // a pinch over Earth never selected it (T-151: the inspector opens on a selection)
  await page.getByRole("button", { name: "Side panel" }).click();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toHaveCount(0);
});

test("VN-PRF-005: two fingers moved together pan, which releases follow", async ({ page }) => {
  const { canvas, cdp, centre: c } = await open(page);
  await gesture(
    cdp,
    [
      { x: c.x - 50, y: c.y },
      { x: c.x + 50, y: c.y },
    ],
    [
      { x: c.x - 50, y: c.y + 120 },
      { x: c.x + 50, y: c.y + 120 },
    ],
  );
  await expect(canvas).toHaveAttribute("data-follow", "");
});

test("VN-PRF-005: a tap on Earth selects it", async ({ page }) => {
  const { cdp, centre } = await open(page);
  await touch(cdp, "touchStart", [centre]);
  await touch(cdp, "touchEnd", []);
  await page.getByRole("button", { name: "Side panel" }).click();
  // T-151: the inspector is the sheet's first content
  const inspector = page.locator("#side-panel").getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByRole("heading", { name: "Earth" })).toBeVisible();
  // T-154: after the sheet's drag handle
  const first = await page.locator("#side-panel > :not(button)").first().getAttribute("aria-label");
  expect(first).toBe("Inspector");
});

// T-154 (VN-PRF-005, VN-UI-001): the phone layout. One-row top bar, two-row time bar, a bottom sheet with snap points.

/** Every rect inside the 390 px wide viewport (the fixed shell hides document scrollWidth, D-026). */
async function inside(page: Page, names: string[], scope = page.locator("body")) {
  for (const name of names) {
    const b = (await scope.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(b, name).not.toBeNull();
    expect(b.x, name).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, name).toBeLessThanOrEqual(390);
  }
}

test("T-154 VN-PRF-005: the bars take under 20% of the screen; the search icon opens the search", async ({ page }) => {
  await open(page);
  const top = (await page.locator("header").boundingBox())!;
  const bottom = (await page.locator("footer").boundingBox())!;
  expect(top.height + bottom.height).toBeLessThan(0.2 * 844);
  expect(top.height).toBeLessThan(56); // one row
  await inside(page, ["Side panel", "Search", "Layers", "Menu"], page.locator("header"));
  const box = page.getByRole("combobox", { name: "Search objects" });
  await expect(box).toBeHidden();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(box).toBeFocused();
  await box.fill("mars");
  await box.press("Enter");
  await expect(page.locator("canvas")).toHaveAttribute("data-follow", "499", { timeout: 8000 });
  await expect(box).toBeHidden(); // closed after the choice
  // Tour and Share live in ⋮
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("menu", { name: "Menu" });
  await expect(menu.getByRole("menuitem", { name: "How vast is it?" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Share" })).toBeVisible();
});

test("T-154 VN-PRF-005: the time bar's two rows: the time opens a picker with Now beside it; playback and rate", async ({
  page,
}) => {
  await open(page);
  const bar = page.locator("footer");
  const time = bar.getByRole("button", { name: /^Change time/ });
  await time.click();
  const picker = page.getByRole("dialog", { name: "Time picker" });
  await expect(picker.getByLabel("Date and time")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
  const rows = new Set<number>();
  for (const name of ["Reverse", "Slower", "Play", "Faster", "Now"]) {
    const b = (await bar.getByRole("button", { name, exact: true }).boundingBox())!;
    rows.add(Math.round(b.y / 10));
  }
  rows.add(Math.round((await time.boundingBox())!.y / 10));
  expect(rows.size).toBe(2);
});

test("T-154 (D-026) VN-PRF-005, VN-ACC-003: with large text Now, every playback control and the scale bar are on screen", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("vastness.prefs", JSON.stringify({ welcomed: true, largeText: true })),
  );
  await open(page);
  await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  await inside(page, ["Reverse", "Slower", "Play", "Faster", "Now"], page.locator("footer"));
  const rate = (await page.getByRole("combobox", { name: "Rate" }).boundingBox())!;
  expect(rate.x + rate.width).toBeLessThanOrEqual(390);
  const scale = (await page.getByRole("figure", { name: "Scale" }).boundingBox())!;
  expect(scale.x).toBeGreaterThanOrEqual(0);
  expect(scale.x + scale.width).toBeLessThanOrEqual(390);
  await inside(page, ["Side panel", "Search", "Layers", "Menu"], page.locator("header"));
});

test("T-154 VN-PRF-005: the sheet has a drag handle with peek, half and full snaps, and drops to peek after a choice", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Side panel" }).click();
  const panel = page.locator("#side-panel");
  await expect(panel).toHaveAttribute("data-snap", "half");
  const handle = panel.getByRole("button", { name: "Sheet size" });
  await handle.focus();
  await page.keyboard.press("ArrowUp");
  await expect(panel).toHaveAttribute("data-snap", "full");
  const full = (await panel.boundingBox())!.height;
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(panel).toHaveAttribute("data-snap", "peek");
  expect((await panel.boundingBox())!.height).toBeLessThan(full / 3);
  // a drag up from peek ends at full
  const h = (await handle.boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  const x = h.x + h.width / 2;
  await gesture(cdp, [{ x, y: h.y + h.height / 2 }], [{ x, y: 120 }], 10);
  await expect(panel).toHaveAttribute("data-snap", "full");
  // choosing an object drops it to peek, so the target shows above it
  await panel.getByRole("button", { name: "Mars", exact: true }).click();
  await expect(panel).toHaveAttribute("data-snap", "peek");
  await expect(page.locator("canvas")).toHaveAttribute("data-follow", "499", { timeout: 8000 });
  const sheetTop = (await panel.boundingBox())!.y;
  const [, sy] = ((await page.locator("canvas").getAttribute("data-view-shift")) ?? "0,0").split(",").map(Number);
  expect(844 / 2 + sy!).toBeLessThan(sheetTop); // the target is centred above the sheet
});

test("VN-PRF-005, VN-ACC-003 (D-054): on a 360 px phone with large text the whole top bar is on screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(VIEW);
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("menu").getByText("Large text", { exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-text", "large");
  const ends = await page
    .locator("header")
    .locator("button:visible, select:visible")
    .evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((r) => ({ right: r.right, width: r.width })));
  expect(ends.length).toBeGreaterThanOrEqual(5);
  for (const e of ends) {
    expect(e.right).toBeLessThanOrEqual(360);
    expect(e.width).toBeGreaterThanOrEqual(24); // WCAG 2.5.8
  }
  await page.screenshot({ path: test.info().outputPath("top-bar-360.png") });
});
