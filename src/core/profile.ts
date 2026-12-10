import type { Ephemeris } from "./ephem/ephemeris.ts";

// T-228 (VN-INF-018, W-066): an object's heliocentric speed and its distances from the Sun and from Earth over a
// span, sampled from the ephemeris only. The chart (src/app/info/ProfileChart) draws it; gravity assists show as
// steps in the speed.

export const EARTH = 399;
export const PROFILE_SAMPLES = 600;
const YEAR = 365.25 * 86_400;

export type ProfileWindow = "whole" | "10y" | "1y";

export interface Span {
  start: number;
  end: number;
}

export interface Profile {
  /** TDB seconds since J2000, ascending and evenly spaced. */
  t: Float64Array;
  /** Heliocentric speed, km/s (NaN where there is no state). */
  speed: Float64Array;
  /** Distance from the Sun, km (NaN where there is no state). */
  sun: Float64Array;
  /** Distance from Earth's centre, km; null for Earth itself. */
  earth: Float64Array | null;
}

/** The span a window covers around TDB t, clipped to the object's coverage; null when nothing is left. */
export function windowSpan(coverage: Span, t: number, kind: ProfileWindow): Span | null {
  if (kind === "whole") return { start: coverage.start, end: coverage.end };
  const half = (kind === "10y" ? 10 : 1) * (YEAR / 2);
  let start = t - half;
  let end = t + half;
  // keep the window's length where the coverage allows, sliding it inside rather than cutting it short
  if (start < coverage.start) [start, end] = [coverage.start, coverage.start + 2 * half];
  if (end > coverage.end) [start, end] = [Math.max(coverage.start, coverage.end - 2 * half), coverage.end];
  return end > start ? { start, end: Math.min(end, coverage.end) } : null;
}

/** n evenly spaced times from span.start to span.end inclusive. */
export function profileTimes(span: Span, n = PROFILE_SAMPLES): Float64Array {
  const out = new Float64Array(n);
  const step = (span.end - span.start) / (n - 1);
  for (let k = 0; k < n; k++) out[k] = span.start + k * step;
  out[n - 1] = span.end;
  return out;
}

/**
 * Samples the profile of `id` over `span`, first loading the chunks each sample needs (the object's and Earth's).
 * Samples without a state (outside the coverage, or a failed chunk) are NaN.
 */
export async function sampleProfile(eph: Ephemeris, id: number, span: Span, n = PROFILE_SAMPLES): Promise<Profile> {
  const t = profileTimes(span, n);
  const ids = id === EARTH ? [id] : [id, EARTH];
  // one load per distinct chunk set: consecutive samples usually share theirs
  let last = "";
  const loads: Promise<void>[] = [];
  for (const tk of t) {
    const key = eph
      .chunksAt(tk, ids)
      .map((c) => c.file)
      .join("|");
    if (key !== last) loads.push(eph.load(tk, ids));
    last = key;
  }
  await Promise.all(loads);

  const speed = new Float64Array(n).fill(NaN);
  const sun = new Float64Array(n).fill(NaN);
  const earth = id === EARTH ? null : new Float64Array(n).fill(NaN);
  const s = new Float64Array(6);
  const e = new Float64Array(6);
  for (let k = 0; k < n; k++) {
    if (eph.state(id, t[k]!, s) !== "ok") continue;
    speed[k] = Math.hypot(s[3]!, s[4]!, s[5]!);
    sun[k] = Math.hypot(s[0]!, s[1]!, s[2]!);
    if (earth && eph.state(EARTH, t[k]!, e) === "ok")
      earth[k] = Math.hypot(s[0]! - e[0]!, s[1]! - e[1]!, s[2]! - e[2]!);
  }
  return { t, speed, sun, earth };
}

export interface Extreme {
  value: number;
  t: number;
}

/** Least and greatest finite values of a series with their times, or null when none is finite. */
export function extremes(t: Float64Array, v: Float64Array): { min: Extreme; max: Extreme } | null {
  let lo = -1;
  let hi = -1;
  for (let k = 0; k < v.length; k++) {
    const x = v[k]!;
    if (!Number.isFinite(x)) continue;
    if (lo < 0 || x < v[lo]!) lo = k;
    if (hi < 0 || x > v[hi]!) hi = k;
  }
  if (lo < 0) return null;
  return { min: { value: v[lo]!, t: t[lo]! }, max: { value: v[hi]!, t: t[hi]! } };
}
