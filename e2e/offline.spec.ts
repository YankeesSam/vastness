import { expect, test } from "@playwright/test";

// T-079 (VN-WEB-003): an installable app that works offline after the first visit, for the planets and every
// spacecraft the user has viewed. The service worker caches the shell and each data file by its content hash.

test.describe("offline", () => {
  test("VN-WEB-003: the web manifest names the app, its start page and installable icons", async ({
    page,
    request,
  }) => {
    await page.goto("./");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(href).toBeTruthy();
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as {
      name: string;
      start_url: string;
      display: string;
      icons: { src: string; sizes: string; type: string; purpose?: string }[];
    };
    expect(manifest.name).toBe("Vastness");
    expect(manifest.start_url).toBe("./");
    expect(manifest.display).toBe("standalone");
    const sizes = manifest.icons.map((i) => i.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
    for (const icon of manifest.icons) {
      const r = await request.get(icon.src);
      expect(r.ok()).toBe(true);
      expect(r.headers()["content-type"]).toContain("image/png");
    }
  });

  test("VN-WEB-003: after one visit the planets and a viewed spacecraft load with the network off", async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("./?t=2026-01-01T00:00:00Z");
    const canvas = page.locator("canvas");
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    // The worker takes control of this page once installed (clients.claim).
    await page.waitForFunction(() => navigator.serviceWorker?.controller !== null, null, { timeout: 20_000 });

    // View a spacecraft: its ephemeris chunk and model come through the controlled page, so they are cached.
    const search = page.getByRole("searchbox", { name: "Search objects" });
    await search.fill("webb");
    await search.press("Enter");
    await page.waitForTimeout(4500); // the fly-to settles (under 4 s, VN-CAM-002) and the fragment holds its end
    await expect(canvas).toHaveAttribute("data-real-models", "James Webb Space Telescope", { timeout: 30_000 });
    await page.waitForLoadState("networkidle");
    // Every data file the page loaded is in the worker's cache (the back-fill of the first files is asynchronous).
    await page.waitForFunction(
      async () => {
        const dirs = /\/(ephem|attitude|models|textures|stars|names|topo)[/.]/;
        const loaded = performance
          .getEntriesByType("resource")
          .map((r) => r.name.split("?")[0]!)
          .filter((u) => dirs.test(new URL(u).pathname));
        const cached = new Set((await (await caches.open("vastness-data")).keys()).map((r) => r.url.split("?")[0]));
        return loaded.length > 0 && loaded.every((u) => cached.has(u));
      },
      null,
      { timeout: 20_000, polling: 250 },
    );

    // Reopen the view as a shared link (the fragment alone: a ?t= reference view would reset the camera).
    const view = new URL(page.url());
    view.search = "";
    await context.setOffline(true);
    await page.goto(view.href);
    await page.reload(); // a hash-only change does not reload
    await expect(canvas).toHaveAttribute("data-scene-ready", "1", { timeout: 20_000 });
    await expect(canvas).toHaveAttribute("data-bodies", "10"); // VN-SCN-001: the Sun, the planets and the Moon
    await expect(canvas).toHaveAttribute("data-real-models", "James Webb Space Telescope", { timeout: 30_000 });
    await context.setOffline(false);
    expect(errors).toEqual([]);
  });
});
