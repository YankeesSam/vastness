import { execSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

// F4 (docs/TESTBED.md): headless Chromium rendering WebGL through SwiftShader, DPR 1, a fixed viewport, against
// the production build served by `vite preview` (T-005).
// E2E_PORT: another local project may already serve 4173, and reuseExistingServer would test that app instead.
const port = Number(process.env.E2E_PORT ?? 4173);
// D-039: browsers refuse to open the Fetch standard's blocked ports (https://fetch.spec.whatwg.org/#port-blocking).
// Headless Chromium lets Playwright through on 4190, but Firefox failed every spec there with "Error setting storage
// state: Navigation is interrupted by another navigation", so say what is wrong instead. Those from 1024 up:
const BLOCKED_PORTS = [
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
];
if (BLOCKED_PORTS.includes(port)) throw new Error(`E2E_PORT=${port} is blocked by browsers; use another, such as 4273`);

const browser = {
  ...devices["Desktop Chrome"],
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1,
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
};
const TIMED = /(perf|camera)\.spec\.ts/;

// T-076 (VN-GEN-011): the browser matrix. Firefox and WebKit run the specs that prove the app works there (shell over
// WebGL 2, choosing an object and its read-outs, the no-WebGL fallback); the full suite, budgets and baselines stay on
// Chromium, whose SwiftShader is the reference renderer (F4). CI installs both with their system libraries. Locally,
// WebKit needs libraries a plain WSL or desktop install may lack (`sudo npx playwright install-deps webkit`), so
// it joins only when they are present; VASTNESS_BROWSERS=chromium,firefox,webkit names the set explicitly.
// Firefox needs a display for WebGL: CI runs e2e under xvfb-run (D-016).
const MATRIX = /(smoke|info|no-webgl)\.spec\.ts/;
function webkitRunnable(): boolean {
  if (process.platform !== "linux") return true;
  try {
    return execSync("ldconfig -p", { encoding: "utf8" }).includes("libgtk-4.so.1");
  } catch {
    return false;
  }
}
const browsers = process.env.VASTNESS_BROWSERS
  ? process.env.VASTNESS_BROWSERS.split(",").map((b) => b.trim())
  : ["chromium", "firefox", ...(process.env.CI || webkitRunnable() ? ["webkit"] : [])];
const matrix = [
  { name: "firefox", use: { ...devices["Desktop Firefox"], viewport: { width: 1280, height: 800 } } },
  { name: "webkit", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 800 } } },
]
  .filter((p) => browsers.includes(p.name))
  .map((p) => ({ ...p, testMatch: MATRIX, testIgnore: TIMED }));

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // Each SwiftShader instance renders on several CPU threads; since the surface textures (T-062) more than 4 at once
  // saturate a 16-core machine and specs time out waiting, and at 4 animation and scene-ready polls still time out
  // in full runs (D-008), so 2 locally. CI keeps the default, half its cores.
  workers: process.env.CI ? "50%" : 2,
  // The default 30s is the whole test, and several expects already budget 20-30s of it. On a GitHub runner the
  // solar-cycle chart (e2e/charts.spec.ts, VN-INF-019) reached its screenshot at 31s and failed both attempts, which
  // failed the shard and blocked Pages (D-038). 60s leaves that headroom; tests that set their own timeout keep it.
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    trace: "retain-on-failure",
    // VN-UI-006 (T-159): every spec starts as a returning visitor, so the first-launch welcome card does not cover the
    // view; e2e/welcome.spec.ts clears this to see it
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://127.0.0.1:${port}`,
          localStorage: [{ name: "vastness.prefs", value: JSON.stringify({ welcomed: true }) }],
        },
      ],
    },
  },
  // Specs that time wall-clock budgets (first render, fly-to) run after the rest, one at a time: SwiftShader renders
  // on the CPU, so parallel specs would be measuring each other.
  projects: [
    {
      name: "chromium",
      use: browser,
      testIgnore: TIMED,
    },
    {
      name: "timed",
      use: browser,
      testMatch: TIMED,
      // after the browser matrix too, or Firefox and WebKit would be rendering while these specs time (D-017)
      dependencies: ["chromium", ...matrix.map((p) => p.name)],
      fullyParallel: false,
      workers: 1,
    },
    ...matrix,
  ],
  webServer: {
    command: `npm run build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
