import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { writeEphemeris } from "../../src/core/ephem/format.ts";
import { checkEphemerides, spacecraftEpochs, type ReferenceFile } from "./check.ts";
import type { CachedResponse } from "./client.ts";
import { canonicalQuery } from "./horizons.ts";
import {
  activeSpacecraft,
  compareObject,
  creditRefresh,
  refreshRecords,
  refreshReferences,
  refreshReport,
  type RefreshObject,
} from "./refresh.ts";
import { gateProblems, workflowSteps } from "../../tests/workflow-steps.ts";

const DAY = 86400;
const YEAR = 365.25 * DAY;

/** One degree-0 segment: the object sits still at (x, y, z) relative to its centre over [t0, t1]. */
function still(t0: number, t1: number, x: number, y = 0, z = 0): Uint8Array {
  return writeEphemeris({ objectId: -1, centerId: 10, degree: 0, segments: [{ t0, t1, coeffs: [x, y, z] }] });
}

function object(id: number, chunks: Array<{ file: string; t0: number; t1: number; center?: number }>): RefreshObject {
  return {
    id,
    name: `craft ${id}`,
    center: 10,
    tolerance_km: 50,
    coverage: { start: chunks[0]!.t0, end: chunks.at(-1)!.t1 },
    chunks: chunks.map((c) => ({
      file: c.file,
      coverage: { start: c.t0, end: c.t1 },
      ...(c.center === undefined ? {} : { center: c.center }),
    })),
  };
}

describe("ephemeris refresh (T-047)", () => {
  it("VN-DAT-006: refreshes the spacecraft whose coverage reaches within a year of now, not planets or ended missions", () => {
    const now = 27 * YEAR;
    const m = {
      objects: [
        { id: 399, name: "Earth", coverage: { start: 0, end: 100 * YEAR } },
        { id: -31, name: "Voyager 1", coverage: { start: -20 * YEAR, end: 100 * YEAR } },
        { id: -82, name: "Cassini", coverage: { start: -3 * YEAR, end: 17.7 * YEAR } },
        { id: -64, name: "OSIRIS-APEX", coverage: { start: 16 * YEAR, end: 26.5 * YEAR } },
        { id: -999, name: "no coverage" },
      ],
    };
    expect(activeSpacecraft(m, now)).toEqual([-64, -31]);
  });

  it("VN-DAT-006: an object that moved by more than its tolerance is reported, with the largest difference and when", () => {
    const before = object(-170, [{ file: "a.bin", t0: 0, t1: 10 * DAY }]);
    const after = object(-170, [
      { file: "b1.bin", t0: 0, t1: 5 * DAY },
      { file: "b2.bin", t0: 5 * DAY, t1: 10 * DAY },
    ]);
    const files: Record<string, Uint8Array> = {
      "a.bin": still(0, 10 * DAY, 1e6),
      "b1.bin": still(0, 5 * DAY, 1e6 + 10),
      "b2.bin": still(5 * DAY, 10 * DAY, 1e6, 120),
    };
    const row = compareObject(
      before,
      (f) => files[f]!,
      after,
      (f) => files[f]!,
    );
    expect(row.moved).toBe(true);
    expect(row.maxKm).toBeCloseTo(120, 9);
    expect(row.epoch).toBeGreaterThanOrEqual(5 * DAY);
    expect(row.samples).toBe(41); // every 6 h over 10 days, both ends included

    const small = compareObject(
      before,
      (f) => files[f]!,
      object(-170, [{ file: "b1.bin", t0: 0, t1: 5 * DAY }]),
      (f) => files[f]!,
    );
    // within tolerance, but the coverage now ends five days earlier: still reported
    expect(small.maxKm).toBeCloseTo(10, 9);
    expect(small.moved).toBe(true);
    expect(small.newEnd).toBe(5 * DAY);
  });

  it("VN-DAT-006: within tolerance and the same coverage is not a move; differing centres are not compared", () => {
    const before = object(-61, [{ file: "a.bin", t0: 0, t1: 4 * DAY }]);
    const after = object(-61, [{ file: "b.bin", t0: 0, t1: 4 * DAY, center: 599 }]);
    const files: Record<string, Uint8Array> = { "a.bin": still(0, 4 * DAY, 5), "b.bin": still(0, 4 * DAY, 5e5) };
    const row = compareObject(
      before,
      (f) => files[f]!,
      after,
      (f) => files[f]!,
    );
    expect(row.samples).toBe(0);
    expect(row.moved).toBe(false);
    const same = compareObject(
      before,
      (f) => files[f]!,
      before,
      (f) => files[f]!,
    );
    expect(same).toMatchObject({ moved: false, maxKm: 0, samples: 17 });
  });

  it("VN-DAT-006: the report lists moved objects first, with the retrieval date, and is deterministic", () => {
    const rows = [
      { id: -96, name: "Parker", maxKm: 3, epoch: 0, toleranceKm: 50, moved: false, oldEnd: 1, newEnd: 1, samples: 9 },
      {
        id: -170,
        name: "JWST",
        maxKm: 812.5,
        epoch: 0,
        toleranceKm: 50,
        moved: true,
        oldEnd: 1,
        newEnd: 1,
        samples: 9,
      },
    ];
    const r = refreshReport(rows, "2026-12-09");
    expect(r).toContain("on 2026-12-09 for the 2 spacecraft still predicted; 1 moved");
    expect(r.indexOf("JWST")).toBeLessThan(r.indexOf("Parker"));
    expect(r).toContain("| -170 | JWST | 812.500 | 2000-01-01 12:00 | 50 | same | **moved** |");
    expect(refreshReport(rows, "2026-12-09")).toBe(r);
  });
});

describe("refresh re-records its references (T-297, D-051)", () => {
  /** Horizons with the new solution: every craft sits still at x = 2e6 km. */
  function horizons() {
    const asked: Array<{ command: string; center: string; jds: string[] }> = [];
    return {
      asked,
      async get(params: Record<string, string>): Promise<CachedResponse> {
        const jds = params.TLIST!.split(" ").map((s) => s.replace(/'/g, ""));
        asked.push({ command: params.COMMAND!, center: params.CENTER!, jds });
        const result = [
          "Target body name: craft (-170)   {source: new_prediction}",
          "Center body name: Sun (10)       {source: DE441}",
          "Reference frame : Ecliptic of J2000.0",
          " JDTDB, Calendar Date (TDB), X, Y, Z, VX, VY, VZ,",
          "$$SOE",
          ...jds.map((jd) => `${jd}000, A.D. x, 2000000.0, 0.0, 0.0, 0.0, 0.0, 0.0,`),
          "$$EOE",
        ].join("\n");
        return {
          body: JSON.stringify({ result }),
          retrieved: "2026-12-22",
          fromCache: false,
          query: canonicalQuery(params),
        };
      },
    };
  }

  it("VN-DAT-006, VN-EPH-008: references follow the refreshed objects, so the check judges a moved prediction by the new Horizons", async () => {
    const craft = (id: number, file: string, days: number) => ({
      ...object(id, [{ file, t0: 0, t1: days * DAY }]),
      kind: "spacecraft",
    });
    const files: Record<string, Uint8Array> = { "new.bin": still(0, 20 * DAY, 2e6), "kept.bin": still(0, 9 * DAY, 7) };
    const manifest = { objects: [craft(-170, "new.bin", 20), craft(-31, "kept.bin", 9)] };
    const client = horizons();
    const recorded = await refreshReferences(manifest, [-170], client);

    // only the refreshed craft is asked about, at the held-out epochs of its refreshed coverage
    expect([...recorded.keys()]).toEqual(["-170.json"]);
    expect(new Set(client.asked.map((a) => a.command))).toEqual(new Set(["'-170'"]));
    expect(client.asked.flatMap((a) => a.jds)).toEqual(spacecraftEpochs(manifest.objects[0]!, 60, 60));
    const ref = JSON.parse(recorded.get("-170.json")!) as ReferenceFile;
    expect(ref).toMatchObject({ id: -170, center: 10, retrieved: "2026-12-22", source: "new_prediction" });

    const check = (r: ReferenceFile) =>
      checkEphemerides({ objects: [manifest.objects[0]!] }, (f) => files[f]!, [r])[0]!;
    expect(check(ref)).toMatchObject({ pass: true, uncovered: 0, maxErrorKm: 0 });
    // the old references hold the old prediction: the failure of D-051
    const old = { ...ref, samples: ref.samples.map((x) => ({ ...x, x: 1e6 })) };
    expect(check(old)).toMatchObject({ pass: false, note: "over tolerance" });
  });

  it("VN-DAT-006: a refreshed object that would keep its old references is an error, not a silent pass", async () => {
    const manifest = { objects: [{ ...object(-170, [{ file: "a", t0: 0, t1: DAY }]), kind: "planet" }] };
    await expect(refreshReferences(manifest, [-170], horizons())).rejects.toThrow(/no references recorded for -170/);
  });
});

describe("refresh credits its retrieval date (T-297)", () => {
  it("VN-DOC-002: the date joins the Horizons row once, and no other row changes", () => {
    const doc = "| A | x | 2026-01-01 |\n| NASA/JPL Horizons, Solar System Dynamics (u) | v | 2026-12-14 |\n";
    const once = creditRefresh(doc, ["2026-12-22", "2026-12-22"]);
    expect(once).toBe(doc.replace("2026-12-14 |", "2026-12-14; predicted spacecraft refreshed 2026-12-22 |"));
    expect(creditRefresh(once, ["2026-12-22"])).toBe(once);
    expect(() => creditRefresh("| A |", ["2026-12-22"])).toThrow(/no JPL Horizons row/);
  });
});

describe("refresh record (T-277)", () => {
  it("VN-INF-023: a run's objects replace their entries, the others keep theirs; nothing compared is null, not 0", () => {
    const row = { name: "", toleranceKm: 50, moved: true, oldEnd: 1, newEnd: 1 };
    const previous = {
      objects: [
        { id: -170, retrieved: "2026-12-01", max_km: 1, epoch: 5 },
        { id: -31, retrieved: "2026-12-01", max_km: 0.2, epoch: 6 },
      ],
    };
    const text = refreshRecords(
      previous,
      [
        { ...row, id: -61, maxKm: 0, epoch: NaN, samples: 0 },
        { ...row, id: -170, maxKm: 371.75049, epoch: 7, samples: 9 },
      ],
      "2026-12-21",
    );
    expect(JSON.parse(text)).toEqual({
      objects: [
        { id: -170, retrieved: "2026-12-21", max_km: 371.75, epoch: 7 },
        { id: -61, retrieved: "2026-12-21", max_km: null, epoch: null },
        { id: -31, retrieved: "2026-12-01", max_km: 0.2, epoch: 6 },
      ],
    });
  });
});

describe("refresh workflow checks itself (T-235)", () => {
  const yml = readFileSync(new URL("../../.github/workflows/refresh.yml", import.meta.url), "utf8");
  const PR = /gh pr create/;
  const GATES = ["npm run ephem:check", "npm test"];

  it("VN-DAT-010: ephem:check and the unit tests run on the refreshed result before the pull request step, and a failing one opens no pull request", () => {
    const steps = workflowSteps(yml, "refresh");
    const runs = steps.map((s) => s.run ?? s.uses ?? "");
    const order = [
      /^npm ci$/,
      /^npm run ephem:refresh/,
      /^npm run gp -- --refresh$/,
      /^npm run ephem:check$/,
      /^npm test$/,
      PR,
    ];
    const at = order.map((re) => runs.findIndex((r) => re.test(r)));
    for (const [i, re] of order.entries()) expect(at[i], String(re)).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(gateProblems(steps, GATES, PR)).toEqual([]);
    expect(steps.at(-1)!.run).toMatch(PR);
    // T-297: the re-recorded references travel with the ephemerides they judge
    expect(steps.at(-1)!.run).toMatch(
      /git add [^\n]*public\/ephem[^\n]*testdata\/reference[^\n]*docs\/DATA_SOURCES\.md/,
    );
    // the pull request says what was checked
    expect(steps.at(-1)!.run).toContain("VN-DAT-010");
  });

  it("VN-DAT-010: the gate check itself catches a skipped, tolerated or late check (workflow lint)", () => {
    const job = (extra: string, order = GATES): string =>
      [
        "jobs:",
        "  refresh:",
        "    steps:",
        "      - run: npm ci",
        ...order.map((g) => `      - run: ${g}`),
        "      - name: Open",
        extra,
        "        run: |",
        "          git push",
        "          gh pr create --base main",
      ]
        .filter(Boolean)
        .join("\n");
    expect(gateProblems(workflowSteps(job(""), "refresh"), GATES, PR)).toEqual([]);
    expect(workflowSteps(job(""), "refresh").at(-1)!.run).toBe("git push\ngh pr create --base main");
    expect(gateProblems(workflowSteps(job("        if: always()"), "refresh"), GATES, PR).join()).toMatch(/if: always/);
    expect(gateProblems(workflowSteps(job("        continue-on-error: true"), "refresh"), GATES, PR).join()).toMatch(
      /continue-on-error/,
    );
    expect(gateProblems(workflowSteps(job("", ["npm test"]), "refresh"), GATES, PR).join()).toMatch(
      /ephem:check does not run/,
    );
  });
});
