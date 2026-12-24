import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { workflowSteps } from "./workflow-steps.ts";

const read = (path: string): string => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("GitHub Pages deploy (T-007)", () => {
  it("VN-WEB-001: deploys main only after CI passed, or on demand", () => {
    const wf = read(".github/workflows/pages.yml");
    expect(wf).toMatch(/workflow_run:\s+workflows: \[CI\]\s+types: \[completed\]\s+branches: \[main\]/);
    expect(wf).toContain("workflow_dispatch:");
    expect(wf).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(wf).toContain("ref: ${{ steps.commit.outputs.sha }}");
  });

  // D-050: an app's repository_dispatch used to build main's head whatever its CI said.
  describe("VN-WEB-001 (D-050): the commit it builds", () => {
    const green = "a".repeat(40);
    const tested = "b".repeat(40);
    const wf = read(".github/workflows/pages.yml");
    /** Runs the workflow's own step with a stand-in `gh` that records its arguments and prints `answer`. */
    const choose = (env: Record<string, string>, answer: string): { sha: string; gh: string } => {
      const dir = mkdtempSync(join(tmpdir(), "vastness-pages-"));
      try {
        writeFileSync(join(dir, "gh"), `#!/bin/sh\necho "$@" >> "${dir}/calls"\necho "${answer}"\n`, { mode: 0o755 });
        writeFileSync(join(dir, "calls"), "");
        writeFileSync(join(dir, "out"), "");
        const run = workflowSteps(wf, "build")[0]!.run!;
        execFileSync("bash", ["-e", "-c", run], {
          stdio: "pipe",
          env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, GITHUB_OUTPUT: join(dir, "out"), ...env },
        });
        const sha = /^sha=(.*)$/m.exec(readFileSync(join(dir, "out"), "utf8"))?.[1] ?? "";
        return { sha, gh: readFileSync(join(dir, "calls"), "utf8") };
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };

    it("after CI: the commit that run tested, without asking", () => {
      expect(choose({ TESTED_SHA: tested }, green)).toEqual({ sha: tested, gh: "" });
    });

    it("on a dispatch: the newest push to main whose CI is green", () => {
      const { sha, gh } = choose({ TESTED_SHA: "" }, green);
      expect(sha).toBe(green);
      for (const a of ["--workflow ci.yml", "--branch main", "--event push", "--status success", "--limit 1"])
        expect(gh).toContain(a);
      expect(wf).toContain("actions: read"); // gh run list needs it
      expect(wf).not.toContain("github.sha");
    });

    it("no green run: the deploy fails and the site stays as it is", () => {
      expect(() => choose({ TESTED_SHA: "" }, "")).toThrow(/no green CI run/);
    });
  });

  it("VN-WEB-004: builds with the root base for the custom domain and publishes dist through the Pages actions", () => {
    const wf = read(".github/workflows/pages.yml");
    expect(wf).toContain("VASTNESS_BASE: /\n");
    expect(wf).not.toContain("VASTNESS_BASE: /vastness/");
    expect(wf).toContain("run: npm run build");
    expect(wf).toMatch(/uses: actions\/upload-pages-artifact@v\d+\s+with:\s+path: dist/);
    expect(wf).toMatch(/uses: actions\/deploy-pages@v\d+/);
    expect(wf).toMatch(/pages: write/);
    expect(wf).toMatch(/id-token: write/);
    expect(wf).toContain("fetch-depth: 0"); // tags for the version in build.json (VN-GEN-006)
  });

  it("VN-WEB-001: vite base is relative by default (LAN, nightly zip) and set by VASTNESS_BASE for Pages", () => {
    const cfg = read("vite.config.ts");
    expect(cfg).toContain('base: process.env.VASTNESS_BASE || "./"');
  });

  it("VN-WEB-001: check-pages.sh exists, is executable and parses", () => {
    const script = new URL("../scripts/check-pages.sh", import.meta.url);
    expect(existsSync(script)).toBe(true);
    execFileSync("bash", ["-n", script.pathname]);
    execFileSync("test", ["-x", script.pathname]);
    const text = read("scripts/check-pages.sh");
    expect(text).toContain("build.json");
  });

  it("VN-WEB-004: check-pages.sh probes https://vastness.page/ and the redirects to it", () => {
    const text = read("scripts/check-pages.sh");
    expect(text).toContain('url="${VASTNESS_PAGES_URL:-https://vastness.page/}"');
    // The GitHub Pages address, www and plain http each answer with a redirect to the custom domain over HTTPS.
    expect(text).toContain("https://yankeessam.github.io/vastness/");
    expect(text).toContain("https://www.vastness.page/");
    expect(text).toContain("http://vastness.page/");
    expect(text).toMatch(/redirect_url/);
  });
});
