import { expect, test } from "@playwright/test";

// T-081 (VN-WEB-005): the built app page has its card, and a preset page shows its own card then opens the app at
// that preset (the refresh carries the camera in the fragment).

test.describe("social preview", () => {
  test("VN-WEB-005: app page card, and p/inner.html opens the app at the inner planets", async ({ page, request }) => {
    const index = await (await request.get("./")).text();
    expect(index).toContain('<meta property="og:image" content="https://yankeessam.github.io/vastness/og/system.png"');
    expect(index).toContain('<meta name="twitter:card" content="summary_large_image"');

    const preset = await (await request.get("p/inner.html")).text();
    expect(preset).toContain('<meta property="og:title" content="Inner planets - Vastness"');
    expect(preset).toContain('<meta property="og:image" content="https://yankeessam.github.io/vastness/og/inner.png"');
    expect((await request.get("og/inner.png")).headers()["content-type"]).toContain("image/png");

    await page.goto("p/inner.html");
    await page.waitForURL(/#v=1&/);
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // The fragment now mirrors the view: the camera is the preset's (Sun-centred, 35 degrees up).
    expect(new URL(page.url()).hash).toMatch(/[#&]c=10,669698500,0,35(&|$)/);
  });
});
