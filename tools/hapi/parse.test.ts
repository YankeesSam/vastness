import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { binMeans, buildInsitu, chunks, orderedParams, parseHapiCsv, round3 } from "./parse";

// T-109 (VN-EXT-013): CDAWeb HAPI CSV to the in-situ files: fill values dropped, binned means, 3 significant figures.

const csv = readFileSync(new URL("../../testdata/hapi/voyager-1-2012-08.csv", import.meta.url), "utf8");
const info = JSON.parse(readFileSync(new URL("../../testdata/hapi/voyager-1-info.json", import.meta.url), "utf8"));

const v1 = {
  craft: -31,
  file: "voyager-1",
  dataset: "VOYAGER1_COHO1HR_MERGED_MAG_PLASMA",
  start: "2012-08-20",
  stop: "2012-09-01",
  bin_hours: 24,
  window_days: 1095,
  series: [
    { param: "ABS_B", label: "Magnetic field strength", units: "nT", log: false },
    { param: "protonFlux1_LECP", label: "Low-energy protons", units: "per cm² s sr MeV", log: true },
    { param: "V", label: "Solar wind speed", units: "km/s", log: false },
    { param: "protonDensity", label: "Proton density", units: "per cm³", log: true },
  ],
  events: [{ date: "2012-08-25", text: "Heliopause" }],
};

describe("HAPI in-situ files (T-109)", () => {
  it("VN-EXT-013: parameters are asked for in the dataset's order (HAPI refuses others)", () => {
    expect(orderedParams(info, ["protonFlux1_LECP", "ABS_B", "V"])).toEqual(["ABS_B", "V", "protonFlux1_LECP"]);
    expect(() => orderedParams(info, ["ABS_B", "nope"])).toThrow(/nope/);
  });

  it("VN-EXT-013: CSV rows to times and values, the dataset's fill (-1e31) as missing", () => {
    const rows = parseHapiCsv(csv, 4, -1e31);
    expect(rows.length).toBe(288);
    expect(rows[0]!.t).toBe(Date.UTC(2012, 7, 20));
    expect(rows.every((r) => Number.isNaN(r.v[1]!))).toBe(true); // V1's plasma instrument has been off since 1980
    expect(() => parseHapiCsv('{"status":{"code":1411}}', 4, -1e31)).toThrow(/HAPI/);
  });

  it("VN-EXT-013: daily means across the heliopause: the field rises, the heliospheric protons fall", () => {
    const rows = parseHapiCsv(csv, 4, -1e31);
    const days = binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 0);
    // means of the hours present, from the fixture by hand: 8 hours on 08-20, 11 on 08-31
    expect(days[0]).toBeCloseTo(0.346875, 6);
    expect(days[11]).toBeCloseTo(0.432, 6);
    const lecp = binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 3);
    expect(lecp[0]).toBeCloseTo(1.3965, 4);
    expect(lecp[11]).toBeCloseTo(0.465836, 5);
    expect(binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 1).every((v) => v === null)).toBe(true);
  });

  it("VN-EXT-013: the file: one array per series aligned to the bins, 3 significant figures, events kept", () => {
    const f = buildInsitu(v1, info, [csv], { retrieved: "2026-12-02", credit: "CDAWeb", source: "https://x" });
    expect(f).toMatchObject({ craft: -31, dataset: v1.dataset, start: "2012-08-20T00:00:00Z", stepS: 86_400 });
    expect(f.series.map((s) => s.key)).toEqual(["ABS_B", "protonFlux1_LECP", "V", "protonDensity"]);
    expect(f.series[0]!.values.length).toBe(12);
    expect(f.series[0]!.values[0]).toBe(0.347);
    expect(f.series[1]!.values[11]).toBe(0.466);
    expect(f.series[2]!.values.every((v) => v === null)).toBe(true);
    expect(f.events).toEqual(v1.events);
  });

  it("rounds to 3 significant figures and splits the span into requests of at most four years", () => {
    expect(round3(0.0012345)).toBe(0.00123);
    expect(round3(152_849)).toBe(153_000);
    expect(chunks("1977-09-06", "1985-01-01", 4)).toEqual([
      ["1977-09-06T00:00:00Z", "1981-09-06T00:00:00Z"],
      ["1981-09-06T00:00:00Z", "1985-01-01T00:00:00Z"],
    ]);
  });
});
