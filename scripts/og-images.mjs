// T-081 (VN-WEB-005): the social preview images, public/og/<preset>.png at 1200 x 630, rendered from the built app
// in headless Chromium (SwiftShader, as the e2e testbed F4). Each is a preset view (src/core/camera/presets.ts) at a
// fixed time with time paused, the interface hidden so the scene and its labels fill the card.
//   npm run build && node scripts/og-images.mjs
// The camera values come from the preset pages the build writes (dist/p/<id>.html), so they match the app.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const PORT = 4179;
const TIME = "2026-06-01T00:00:00Z";
const WIDTH = 1200;
const HEIGHT = 630;
const root = new URL("../", import.meta.url);
const out = new URL("public/og/", root);

const presets = readdirSync(new URL("dist/p/", root))
  .filter((f) => f.endsWith(".html"))
  .map((f) => {
    const html = readFileSync(new URL(`dist/p/${f}`, root), "utf8");
    const c = html.match(/url=\.\.\/#v=1&c=([^"]+)"/)[1]; // target, km, azimuth and elevation in degrees
    return { id: f.slice(0, -5), cam: c };
  })
  .sort((a, b) => a.id.localeCompare(b.id));

const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], {
  cwd: root,
  stdio: "ignore",
});
try {
  const base = `http://127.0.0.1:${PORT}/`;
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {
      if (i > 100) throw new Error("vite preview did not start");
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  const browser = await chromium.launch({
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
  // The page's own policy forbids the injected style that hides the interface; the images are made offline.
  const context = await browser.newContext({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
    bypassCSP: true,
    serviceWorkers: "block",
  });
  mkdirSync(out, { recursive: true });
  for (const p of presets) {
    const page = await context.newPage();
    await page.goto(`${base}?t=${TIME}&still=1&cam=${p.cam}&layers=bodies,textures,labels,orbits,trails,stars`);
    const canvas = page.locator("canvas");
    await canvas.waitFor();
    await page.waitForFunction(
      () => {
        const c = document.querySelector("canvas");
        return c?.dataset.sceneReady === "1" && (c.dataset.trailsPending ?? "0") === "0";
      },
      null,
      { timeout: 60_000 },
    );
    await page.addStyleTag({
      content: "header, aside, footer, figure, [role=status], [role=note] { visibility: hidden !important; }",
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: new URL(`${p.id}.png`, out).pathname });
    console.log(`og/${p.id}.png`);
    await page.close();
  }
  await browser.close();
} finally {
  server.kill();
}
