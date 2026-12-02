import { describe, expect, it } from "vitest";
import { formatUtc, parseUtc } from "../time/scales";
import { binAt, binStart, plotWindow } from "./insitu";
import type { InsituFile } from "./types";

// T-109 (VN-EXT-013): the measurement at the time shown, and the stretch of it the info panel plots.

const file: InsituFile = {
  craft: -31,
  dataset: "X",
  credit: "c",
  source: "s",
  retrieved: "2026-12-02",
  start: "2012-08-20T00:00:00Z",
  stepS: 86_400,
  windowDays: 3,
  series: [
    { key: "B", label: "Field", units: "nT", log: false, values: [0.1, 0.2, null, 0.4, 0.5, 0.6, 0.7, 0.8] },
    { key: "P", label: "Protons", units: "x", log: true, values: [1, 10, 100, null, 1000, 1, 1, 1] },
  ],
  events: [],
};

describe("in-situ read-outs", () => {
  it("VN-EXT-013: the bin holding the time shown, its start, and nothing outside the span", () => {
    const t = parseUtc("2012-08-23T12:00:00");
    expect(binAt(file, t)).toBe(3);
    expect(binAt(file, parseUtc("2012-08-20T00:00:00"))).toBe(0);
    expect(binAt(file, parseUtc("2012-08-19T23:59:00"))).toBe(-1);
    expect(binAt(file, parseUtc("2012-08-28T00:00:00"))).toBe(-1);
  });

  it("VN-EXT-013: bins are UTC days: 35 years and 23 leap seconds on, a bin still starts at midnight UTC", () => {
    const long = {
      ...file,
      start: "1977-09-06T00:00:00Z",
      series: [{ ...file.series[0]!, values: new Array(13000).fill(1) }],
    };
    const i = 12_772; // 1977-09-06 + 12,772 days = 2012-08-25
    expect(formatUtc(binStart(long, i), 0)).toBe("2012-08-25T00:00:00Z");
    expect(binAt(long, parseUtc("2012-08-25T00:00:00"))).toBe(i);
    expect(binAt(long, parseUtc("2012-08-24T23:59:59"))).toBe(i - 1);
  });

  it("VN-EXT-013: the plot spans windowDays either side, x 0..1, gaps where there is no measurement", () => {
    const t = parseUtc("2012-08-23T12:00:00");
    const w = plotWindow(file, 0, t);
    // 2012-08-20T12 to 2012-08-26T12: bins 0..6 by their middles (bin i is drawn at its middle)
    expect(w.points.map((p) => p.i)).toEqual([0, 1, 3, 4, 5, 6]);
    expect(w.points[0]!.x).toBeCloseTo(0, 9);
    expect(w.points.at(-1)!.x).toBeCloseTo(1, 9);
    expect(w.gapsBefore).toEqual([2]); // bin 2 is missing: the line breaks before point 2 (bin 3)
    expect(w.min).toBe(0.1);
    expect(w.max).toBe(0.7);
    expect(w.nowX).toBeCloseTo(0.5, 9);
  });

  it("VN-EXT-013: log series are plotted by their logarithm, zero and below left out", () => {
    const w = plotWindow({ ...file, windowDays: 2 }, 1, parseUtc("2012-08-22T12:00:00"));
    expect(w.points.map((p) => p.y)).toEqual([0, 1, 2, 3]);
    expect(w.min).toBe(0);
    expect(w.max).toBe(3);
  });
});
