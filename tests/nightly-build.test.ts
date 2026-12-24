import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// T-008: scripts/nightly-build.sh is run twice into separate folders. VASTNESS_NIGHTLY_FAST=1 skips npm ci,
// typecheck and the unit tests (this test is one of them) but still builds the app.
const root = fileURLToPath(new URL("../", import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "vastness-nightly-"));
const outA = join(tmp, "a");
const outB = join(tmp, "b");
const sh = (cmd: string, args: string[], env: Record<string, string> = {}): string =>
  execFileSync(cmd, args, { cwd: root, encoding: "utf8", env: { ...process.env, ...env } });
// D-020: the builds run as async child processes. execFileSync held the worker's event loop for about 73 s, so it
// could not answer vitest's RPC ("Timeout calling onTaskUpdate"), and the run failed with every test passing.
const run = promisify(execFile);
const build = async (out: string, release = ""): Promise<void> => {
  await run("bash", ["scripts/nightly-build.sh", out], {
    cwd: root,
    env: { ...process.env, VASTNESS_NIGHTLY_FAST: "1", VASTNESS_RELEASE: release },
    maxBuffer: 64 * 1024 * 1024,
  });
};
const zipList = (zip: string): string[] =>
  sh("unzip", ["-Z1", zip])
    .split("\n")
    .filter((l) => l && !l.endsWith("/"));

// D-056: a full run on a busy machine once passed the two builds' old limit of 120 s, which failed this file and
// skipped its 8 tests. The limit is only there to end a hung build, so it is far above the time one takes.
const BUILD_LIMIT = 600_000;

let files: string[] = [];
let ver = "";

beforeAll(async () => {
  await build(outA);
  await build(outB);
  files = readdirSync(outA).sort();
  ver = (JSON.parse(readFileSync(join(outA, "build.json"), "utf8")) as { version: string }).version;
}, 2 * BUILD_LIMIT);

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("nightly build (T-008)", () => {
  it("VN-DOC-005: publishes the web zip, docs zip, notices, build.json and SHA256SUMS", () => {
    expect(ver).toMatch(/-nightly$/);
    expect(files).toEqual(
      [
        "SHA256SUMS",
        "THIRD_PARTY_NOTICES.txt",
        "build.json",
        `vastness-${ver}-docs.zip`,
        `vastness-${ver}-web.zip`,
      ].sort(),
    );
  });

  it("VN-DOC-005: build.json names HEAD and its commit time, with sorted keys", () => {
    const text = readFileSync(join(outA, "build.json"), "utf8");
    const json = JSON.parse(text) as Record<string, string>;
    expect(Object.keys(json)).toEqual(["commit", "commit_time", "name", "version"]);
    expect(json.commit).toBe(sh("git", ["rev-parse", "--short=12", "HEAD"]).trim());
    expect(json.commit_time).toBe(sh("git", ["log", "-1", "--format=%cI", "HEAD"]).trim());
    expect(json.name).toBe("vastness");
  });

  it("VN-DOC-005: SHA256SUMS lists exactly the other files and matches them", () => {
    const sums = readFileSync(join(outA, "SHA256SUMS"), "utf8").trim().split("\n");
    expect(sums.map((l) => l.split(/\s+\*?/)[1]).sort()).toEqual(files.filter((f) => f !== "SHA256SUMS"));
    expect(() => execFileSync("sha256sum", ["--quiet", "-c", "SHA256SUMS"], { cwd: outA })).not.toThrow();
  });

  it("VN-GEN-007: the web zip carries the app, LICENSE, NOTICE, third-party notices and build.json", () => {
    const entries = zipList(join(outA, `vastness-${ver}-web.zip`));
    const dir = `vastness-${ver}-web/`;
    for (const f of ["index.html", "LICENSE", "NOTICE", "THIRD_PARTY_NOTICES.txt", "build.json"]) {
      expect(entries, f).toContain(dir + f);
    }
    expect(entries.some((e) => e.startsWith(`${dir}assets/`) && e.endsWith(".js"))).toBe(true);
    expect(entries).toEqual([...entries].sort());
  });

  it("VN-DOC-005: the docs zip carries README, LICENSE, NOTICE and docs/", () => {
    const entries = zipList(join(outA, `vastness-${ver}-docs.zip`));
    const dir = `vastness-${ver}-docs/`;
    for (const f of [
      "README.md",
      "CHANGELOG.md",
      "LICENSE",
      "NOTICE",
      "build.json",
      "docs/REQUIREMENTS.md",
      "docs/adr/0001-stack.md",
    ]) {
      expect(entries, f).toContain(dir + f);
    }
  });

  it("VN-GEN-010: two builds of the same commit are byte-identical", () => {
    expect(readFileSync(join(outB, "SHA256SUMS"), "utf8")).toBe(readFileSync(join(outA, "SHA256SUMS"), "utf8"));
  });
});

// T-083: release mode (VASTNESS_RELEASE) in this file so its build never runs beside the nightly builds above
// (both write dist/).
describe("release build (T-083)", () => {
  const out = join(tmp, "release");
  let files: string[] = [];
  beforeAll(async () => {
    await build(out, "v1.0.0");
    files = readdirSync(out).sort();
  }, BUILD_LIMIT);

  it("VN-EPH-008: the version is the tag and ACCURACY.md is attached and summed", () => {
    expect((JSON.parse(readFileSync(join(out, "build.json"), "utf8")) as { version: string }).version).toBe("v1.0.0");
    expect(files).toEqual(
      [
        "ACCURACY.md",
        "SHA256SUMS",
        "THIRD_PARTY_NOTICES.txt",
        "build.json",
        "vastness-v1.0.0-docs.zip",
        "vastness-v1.0.0-web.zip",
      ].sort(),
    );
    const acc = readFileSync(join(out, "ACCURACY.md"), "utf8");
    expect(acc).toMatch(/^# Vastness v1\.0\.0 accuracy/);
    expect(acc).toContain("| Object | ID | Samples |");
    expect(readFileSync(join(out, "SHA256SUMS"), "utf8")).toContain("ACCURACY.md");
  });

  it("VN-GEN-007: a release version must look like vMAJOR.MINOR.PATCH", () => {
    expect(() =>
      execFileSync("bash", ["scripts/nightly-build.sh", join(tmp, "bad")], {
        cwd: root,
        stdio: "pipe",
        env: { ...process.env, VASTNESS_NIGHTLY_FAST: "1", VASTNESS_RELEASE: "1.0" },
      }),
    ).toThrow();
  });
});
