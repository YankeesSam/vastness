import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cycleExtremes, monthlyMeans, smoothed13 } from "./cycle";
import type { SrsDay, SrsYearFile } from "./types";

// T-230 (VN-INF-019): the solar cycle from the shipped SESC daily sunspot numbers (public/spaceweather/srs). The
// references are SIDC's (WDC-SILSO, Royal Observatory of Belgium) cycle dates: minima December 2008 and December
// 2019; maxima of cycles 23 and 24 in 2000-2002 (a double peak, April 2000 and November 2001) and April 2014, and
// cycle 25's in 2024 (provisional, October 2024). The SESC numbers are not SILSO's, so years are checked, not months.

const dir = new URL("../../../public/spaceweather/srs/", import.meta.url);
const days: SrsDay[] = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .flatMap((f) => (JSON.parse(readFileSync(new URL(f, dir), "utf8")) as SrsYearFile).days);

const day = (date: string, ssn: number | null): SrsDay => ({ date, ssn, regions: null });

describe("solar cycle (VN-INF-019)", () => {
  it("VN-INF-019: monthly means skip days without a number", () => {
    const m = monthlyMeans([
      day("2001-01-01", 100),
      day("2001-01-02", 50),
      day("2001-01-03", null),
      day("2001-02-01", 7),
    ]);
    expect(m.map((x) => [x.month, x.mean, x.days])).toEqual([
      ["2001-01", 75, 2],
      ["2001-02", 7, 1],
    ]);
  });

  it("VN-INF-019: the 13-month smoothing weighs the end months by half and needs all 13 months", () => {
    const m = Array.from({ length: 14 }, (_, k) => ({
      month: `2001-${String(k + 1).padStart(2, "0")}`.replace("2001-13", "2002-01").replace("2001-14", "2002-02"),
      t: k,
      mean: k === 0 ? 24 : 12,
      days: 30,
    }));
    const s = smoothed13(m);
    expect(s[6]).toBeCloseTo((0.5 * 24 + 11 * 12 + 0.5 * 12) / 12, 12);
    expect(s[7]).toBeCloseTo(12, 12);
    expect(Number.isNaN(s[5]!)).toBe(true);
    expect(Number.isNaN(s[8]!)).toBe(true);
    m.splice(3, 1); // a missing month breaks the run
    expect(smoothed13(m).every(Number.isNaN)).toBe(true);
  });

  it("VN-INF-019: a flat top or bottom is one extreme, at its first month", () => {
    const vals = [1, 2, 3, 5, 5, 3, 2, 1, 1, 2, 3];
    const means = vals.map((mean, k) => ({ month: `m${String(k).padStart(2, "0")}`, t: k, mean, days: 30 }));
    const x = cycleExtremes(means, Float64Array.from(vals), 3, 2);
    expect(x.map((e) => [e.kind, e.month])).toEqual([
      ["max", "m03"],
      ["min", "m07"],
    ]);
  });

  it("VN-INF-019: on the shipped record, the maxima of cycles 23-25 and the minima of 2008 and 2019", () => {
    const means = monthlyMeans(days);
    expect(means[0]!.month).toBe("1996-01");
    const x = cycleExtremes(means, smoothed13(means));
    const year = (k: "max" | "min") => x.filter((e) => e.kind === k).map((e) => Number(e.month.slice(0, 4)));
    const maxima = year("max");
    const minima = year("min");
    expect(maxima).toHaveLength(3);
    expect(maxima[0]).toBeGreaterThanOrEqual(2000);
    expect(maxima[0]).toBeLessThanOrEqual(2002);
    expect(maxima[1]).toBe(2014);
    expect([2024, 2025]).toContain(maxima[2]);
    expect(minima).toHaveLength(2);
    expect([2008, 2009]).toContain(minima[0]);
    expect([2019, 2020]).toContain(minima[1]);
  });
});
