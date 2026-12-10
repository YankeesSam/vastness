import { tdbFromUtc } from "../time/scales.ts";
import type { SrsDay } from "./types.ts";

// T-230 (VN-INF-019, W-073): the solar cycle from the SESC daily sunspot numbers shipped for VN-EXT-033: monthly
// means, their 13-month smoothed mean (SIDC's classic smoothing: the 13 months centred on each, the end months at half
// weight), and the smoothed mean's maxima and minima.

export interface MonthMean {
  /** YYYY-MM */
  month: string;
  /** The middle of the month, TDB seconds since J2000. */
  t: number;
  mean: number;
  /** Days with a sunspot number. */
  days: number;
}

export interface CycleExtreme {
  kind: "max" | "min";
  month: string;
  t: number;
  value: number;
}

/** Monthly means of the days that have a sunspot number, in month order. */
export function monthlyMeans(days: Iterable<SrsDay>): MonthMean[] {
  const sums = new Map<string, { sum: number; n: number }>();
  for (const d of days) {
    if (d.ssn === null) continue;
    const m = d.date.slice(0, 7);
    const s = sums.get(m) ?? { sum: 0, n: 0 };
    s.sum += d.ssn;
    s.n++;
    sums.set(m, s);
  }
  return [...sums.keys()].sort().map((month) => {
    const { sum, n } = sums.get(month)!;
    const [y, mo] = month.split("-").map(Number) as [number, number];
    return { month, t: tdbFromUtc(y, mo, 15, 43_200), mean: sum / n, days: n };
  });
}

const nextMonth = (m: string): string => {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`;
};

/**
 * The 13-month smoothed mean at each month: NaN where the 13 months are not all there (the first and last six, and
 * around a month with no data).
 */
export function smoothed13(means: readonly MonthMean[]): Float64Array {
  const out = new Float64Array(means.length).fill(NaN);
  for (let i = 6; i + 6 < means.length; i++) {
    let ok = true;
    for (let k = i - 6; k < i + 6 && ok; k++) ok = nextMonth(means[k]!.month) === means[k + 1]!.month;
    if (!ok) continue;
    let s = 0;
    for (let k = -6; k <= 6; k++) s += means[i + k]!.mean * (Math.abs(k) === 6 ? 0.5 : 1);
    out[i] = s / 12;
  }
  return out;
}

/**
 * The smoothed mean's maxima and minima: a month whose value is the greatest (least) over the 30 months either side
 * that have one, with at least 12 such months on each side (so the open end of the record names none too early).
 */
export function cycleExtremes(
  means: readonly MonthMean[],
  smooth: Float64Array,
  reach = 30,
  side = 12,
): CycleExtreme[] {
  const out: CycleExtreme[] = [];
  for (let i = 0; i < smooth.length; i++) {
    const v = smooth[i]!;
    if (!Number.isFinite(v)) continue;
    let max = true;
    let min = true;
    let before = 0;
    let after = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(smooth.length - 1, i + reach); k++) {
      const w = smooth[k]!;
      if (k === i || !Number.isFinite(w)) continue;
      if (k < i) before++;
      else after++;
      // a tie goes to the earlier month, so a flat top is one extreme
      if (w > v || (k < i && w === v)) max = false;
      if (w < v || (k < i && w === v)) min = false;
    }
    if (before < side || after < side || (!max && !min)) continue;
    out.push({ kind: max ? "max" : "min", month: means[i]!.month, t: means[i]!.t, value: v });
  }
  return out;
}
