import { parseUtc } from "../time/scales";
import type { InsituFile } from "./types";

// T-109 (VN-EXT-013): reading the in-situ files at the time shown. Bin i covers UTC [start + i step, start +
// (i+1) step) as the pipeline binned it (Unix time: UTC calendar days, leap seconds not counted); each bin's own UTC
// start is taken to TDB, so a leap second never moves a bin across a date.

/** 1 ms: UTC bin edges taken to TDB carry microseconds of the TDB - TT periodic term. */
const EPS_S = 1e-3;

const startMs = new WeakMap<InsituFile, number>();
function unixStart(f: InsituFile): number {
  let s = startMs.get(f);
  if (s === undefined) {
    s = Date.parse(f.start);
    startMs.set(f, s);
  }
  return s;
}

/** TDB start of bin i. */
export function binStart(f: InsituFile, i: number): number {
  const iso = new Date(unixStart(f) + i * f.stepS * 1000).toISOString();
  return parseUtc(iso.slice(0, 23));
}

/** Index of the bin holding TDB time t, or -1 outside the file's span. */
export function binAt(f: InsituFile, t: number): number {
  const n = f.series[0]?.values.length ?? 0;
  const t0 = binStart(f, 0);
  let i = Math.floor((t - t0 + EPS_S) / f.stepS);
  // leap seconds since the start make the estimate at most one bin late
  if (i > 0 && i <= n && t + EPS_S < binStart(f, i)) i--;
  return i >= 0 && i < n ? i : -1;
}

export interface PlotPoint {
  /** Bin index. */
  i: number;
  /** 0..1 across the window. */
  x: number;
  /** The value, or its log10 for a log series. */
  y: number;
}

export interface PlotWindow {
  points: PlotPoint[];
  /** Indices into points where the line breaks (a missing bin before that point). */
  gapsBefore: number[];
  min: number;
  max: number;
  /** The time shown, 0..1 across the window. */
  nowX: number;
  /** TDB bounds of the window. */
  t0: number;
  t1: number;
}

/** The plotted stretch of series `k`: windowDays either side of t, each bin at its middle. */
export function plotWindow(f: InsituFile, k: number, t: number): PlotWindow {
  const s = f.series[k]!;
  const half = f.windowDays * 86_400;
  const t0 = t - half;
  const t1 = t + half;
  // candidates by the fixed step, then each bin's middle placed by its own UTC start
  const b0 = binStart(f, 0);
  const first = Math.max(0, Math.floor((t0 - b0) / f.stepS) - 1);
  const last = Math.min(s.values.length - 1, Math.ceil((t1 - b0) / f.stepS) + 1);
  const points: PlotPoint[] = [];
  const gapsBefore: number[] = [];
  let min = Infinity;
  let max = -Infinity;
  let prev = -2;
  for (let i = first; i <= last; i++) {
    const v = s.values[i];
    if (v === null || v === undefined || (s.log && v <= 0)) continue;
    const mid = binStart(f, i) + f.stepS / 2;
    if (mid < t0 - EPS_S || mid > t1 + EPS_S) continue;
    const y = s.log ? Math.log10(v) : v;
    if (prev >= 0 && i !== prev + 1) gapsBefore.push(points.length);
    points.push({ i, x: (mid - t0) / (t1 - t0), y });
    prev = i;
    if (y < min) min = y;
    if (y > max) max = y;
  }
  return { points, gapsBefore, min, max, nowX: 0.5, t0, t1 };
}
