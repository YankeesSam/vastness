import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
// @ts-expect-error -- plain .mjs script without type declarations
import * as notes from "../scripts/release-notes.mjs";

// T-083: v1.0.0. A tag v* runs .github/workflows/release.yml, which builds with scripts/nightly-build.sh in
// release mode (VASTNESS_RELEASE=<tag>: no -nightly suffix, ACCURACY.md from npm run ephem:check attached) and
// publishes a release (the release build itself is tested in nightly-build.test.ts, which owns dist/) whose notes are the CHANGELOG section plus the accuracy summary (VN-EPH-008).
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path: string): string => readFileSync(join(root, path), "utf8");
const api = notes as {
  changelogSection: (changelog: string, version: string) => string;
  accuracySummary: (table: string) => string;
  releaseNotes: (o: { changelog: string; version: string; accuracy: string }) => string;
};

const TABLE = [
  "| Object | ID | Samples | Max error (km) | At JD TDB | Tolerance (km) | Result |",
  "|---|---|---|---|---|---|---|",
  "| Mercury | 199 | 100 | 0.512 | 2451545.100000 | 1 | pass |",
  "| Moon | 301 | 100 | 0.034 | 2451545.200000 | 0.1 | pass |",
  "",
].join("\n");

describe("release notes (T-083)", () => {
  it("VN-EPH-008: takes the CHANGELOG section of the version and nothing after it", () => {
    const log =
      "# Changelog\n\n## [1.1.0] - 2027-01-01\n\nLater.\n\n## [1.0.0] - 2026-12-02\n\nFirst.\n\n## [0.1.0]\n\nOld.\n";
    expect(api.changelogSection(log, "v1.0.0")).toBe("First.");
    expect(api.changelogSection(log, "1.1.0")).toBe("Later.");
    expect(() => api.changelogSection(log, "v2.0.0")).toThrow(/no section/);
  });

  it("VN-EPH-008: summarises the accuracy table: objects, all pass, worst ratio to tolerance", () => {
    expect(api.accuracySummary(TABLE)).toBe(
      "All 2 objects within tolerance against held-out Horizons samples; closest to its limit: Mercury, 0.512 km of 1 km.",
    );
    expect(() =>
      api.accuracySummary(TABLE.replace("| 0.034 | 2451545.200000 | 0.1 | pass |", "| 0.2 | x | 0.1 | FAIL |")),
    ).toThrow(/Moon/);
  });

  it("VN-EPH-008: the notes carry the changelog section, the summary and the full table", () => {
    const text = api.releaseNotes({
      changelog: "## [1.0.0] - 2026-12-02\n\nFirst.\n",
      version: "v1.0.0",
      accuracy: TABLE,
    });
    expect(text).toContain("First.");
    expect(text).toContain("## Accuracy");
    expect(text).toContain("All 2 objects within tolerance");
    expect(text).toContain("| Moon | 301 |");
    expect(text).toContain("ACCURACY.md");
  });

  it("VN-GEN-007: CHANGELOG has a 1.0.0 section and package.json says 1.0.0", () => {
    expect(api.changelogSection(read("CHANGELOG.md"), "v1.0.0")).toMatch(/Apache License 2\.0/);
    expect((JSON.parse(read("package.json")) as { version: string }).version).toBe("1.0.0");
  });

  it("VN-GEN-007: release.yml publishes a full release for a v* tag from the release build", () => {
    const wf = read(".github/workflows/release.yml");
    expect(wf).toMatch(/push:\s+tags: \["v\*"\]/);
    expect(wf).toContain("contents: write");
    expect(wf).toContain("fetch-depth: 0");
    expect(wf).toContain("VASTNESS_RELEASE: ${{ github.ref_name }}");
    expect(wf).toContain("bash scripts/nightly-build.sh release");
    expect(wf).toContain("node scripts/release-notes.mjs");
    expect(wf).toContain("--verify-tag");
    expect(wf).not.toContain("--prerelease");
  });
});
