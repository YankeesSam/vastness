import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

/** The e2e jobs of ci.yml's matrix: the browsers each installs and the arguments it gives Playwright. */
const e2eJobs = (ci: string): { name: string; browsers: string[]; args: string[] }[] =>
  [...ci.matchAll(/- \{ name: ([\w-]+), browsers: ([\w ]+), args: "([^"]+)" \}/g)].map((m) => ({
    name: m[1]!,
    browsers: m[2]!.split(" "),
    args: m[3]!.split(" "),
  }));

/**
 * The tests `playwright test` would run in CI, one "[project] › file:line:col › title" each; nothing is started. Each
 * call has its own transform cache: calls side by side on one cold cache read half-written entries and give a test the
 * line it has in the compiled file.
 */
async function listTests(args: string[], env: Record<string, string> = {}): Promise<string[]> {
  const cache = mkdtempSync(join(tmpdir(), "vastness-pw-"));
  try {
    const { stdout } = await promisify(execFile)("npx", ["playwright", "test", "--list", "--reporter=list", ...args], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: {
        ...process.env,
        CI: "1",
        VASTNESS_BROWSERS: "chromium,firefox,webkit",
        E2E_PORT: "4173",
        PWTEST_CACHE_DIR: cache,
        ...env,
      },
      maxBuffer: 16 * 1024 * 1024,
    });
    return stdout
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith("["));
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
}

describe("CI workflow (T-006)", () => {
  const ci = read(".github/workflows/ci.yml");

  it("VN-WEB-001: runs on main and pull requests, cancels superseded runs, caches npm", () => {
    expect(ci).toMatch(/push:\s+branches: \[main\]/);
    expect(ci).toContain("pull_request:");
    expect(ci).toContain("cancel-in-progress: true");
    expect(ci).toContain("cache: npm");
    expect(ci).toContain("node-version: 22");
  });

  it("VN-WEB-001, VN-GEN-011: runs every local check in order, then e2e in Chromium, Firefox and WebKit", () => {
    const steps = [
      "npm ci",
      "npm run check-deps",
      "npm run typecheck",
      "npm run format:check",
      "npm test",
      "npm run build",
      "npm run check-size",
      "npx playwright install --with-deps ${{ matrix.browsers }}",
      "xvfb-run -a npm run e2e -- --no-deps ${{ matrix.args }}", // D-016: headless Firefox needs a display for WebGL
    ];
    const at = steps.map((s) => ci.indexOf(`run: ${s}`));
    for (const [i, s] of steps.entries()) expect(at[i], s).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("VN-WEB-001 (D-038): e2e runs in several jobs beside the checks, each job with a time limit", () => {
    expect(e2eJobs(ci).length).toBeGreaterThanOrEqual(2);
    expect(ci).toContain("fail-fast: false");
    const jobs = ci
      .slice(ci.indexOf("\njobs:"))
      .split(/\n  (?=[a-z0-9-]+:\n)/)
      .slice(1);
    expect(jobs.length).toBeGreaterThanOrEqual(2);
    for (const j of jobs) expect(j, j.split("\n")[0]).toMatch(/timeout-minutes: \d+/);
  });

  it("VN-GEN-011 (D-049): the e2e jobs share no test, add up to the whole suite and leave timed specs alone", async () => {
    const jobs = e2eJobs(ci);
    const [all, ...lists] = await Promise.all(
      [[], ...jobs.map((j) => ["--no-deps", ...j.args])].map((a) => listTests(a)),
    );
    expect(all!.length).toBeGreaterThan(200);
    expect(lists.flat().sort()).toEqual([...all!].sort());
    for (const [i, list] of lists.entries()) {
      const projects = [...new Set(list.map((id) => /^\[([^\]]+)\]/.exec(id)![1]!))].sort();
      if (projects.includes("timed")) expect(projects, jobs[i]!.name).toEqual(["timed"]); // D-017
      const needed = [...new Set(projects.map((p) => (p === "timed" ? "chromium" : p)))].sort();
      expect(jobs[i]!.browsers.sort(), jobs[i]!.name).toEqual(needed);
    }
  });

  it("D-039: the Playwright config refuses a port browsers block, and takes the ones beside it", async () => {
    await expect(listTests(["e2e/no-webgl.spec.ts"], { E2E_PORT: "4190" })).rejects.toThrow(/E2E_PORT=4190 is blocked/);
    expect((await listTests(["e2e/no-webgl.spec.ts"], { E2E_PORT: "4191" })).length).toBeGreaterThan(0);
  });

  it("VN-WEB-001: README shows the CI badge for main", () => {
    expect(read("README.md")).toContain(
      "https://github.com/YankeesSam/vastness/actions/workflows/ci.yml/badge.svg?branch=main",
    );
  });
});
