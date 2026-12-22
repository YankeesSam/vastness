// T-276 (VN-SCN-024): the Sun's wobble, its centre about the solar-system barycentre. Pure: no three.js or DOM.
//
// The ephemeris stores the barycentre (Horizons 0) relative to the Sun's centre (T-275); the Sun from the barycentre is
// its opposite. The planets pull the Sun around, Jupiter the most, so the path's strongest period is Jupiter's.

import { BODIES } from "./constants.ts";
import type { Ephemeris } from "./ephem/ephemeris.ts";

export const BARYCENTRE_ID = 0;
/** 30 days: under a hundredth of Jupiter's turn, so the drawn path is smooth. */
const STEP_S = 30 * 86400;
const YEAR_S = 365.25 * 86400;

export interface WobblePath {
  /** TDB seconds since J2000, ascending, evenly spaced. */
  readonly t: Float64Array;
  /** The Sun's centre from the barycentre, ecliptic J2000 km, 3 per time. */
  readonly km: Float64Array;
}

/** The path over the stored span, loading its chunks; null where the ephemeris has no barycentre. */
export async function sampleWobble(eph: Ephemeris): Promise<WobblePath | null> {
  const span = eph.has(BARYCENTRE_ID) ? eph.coverage(BARYCENTRE_ID) : null;
  if (!span) return null;
  const n = Math.ceil((span.end - span.start) / STEP_S) + 1;
  const t = Float64Array.from({ length: n }, (_, i) => span.start + ((span.end - span.start) * i) / (n - 1));
  t[n - 1] = span.end;
  const loads: Promise<void>[] = [];
  // one load a year asks for every chunk (each is loaded once)
  for (let s = span.start; s < span.end; s += YEAR_S) loads.push(eph.load(s, [BARYCENTRE_ID]));
  loads.push(eph.load(span.end, [BARYCENTRE_ID]));
  await Promise.all(loads);
  const km = new Float64Array(3 * n);
  const st = new Float64Array(6);
  for (let i = 0; i < n; i++) {
    const status = eph.state(BARYCENTRE_ID, t[i]!, st);
    if (status !== "ok") throw new Error(`barycentre at ${t[i]}: ${status}`);
    for (let k = 0; k < 3; k++) km[3 * i + k] = -st[k]!;
  }
  return { t, km };
}

/**
 * The period (years, 5 to 100) of the strongest circular motion in the path in the planets' sense: the peak of the
 * Fourier power of x + iy, its mean removed, over finely spaced frequencies.
 */
export function strongestPeriodYears({ t, km }: WobblePath): number {
  const n = t.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += km[3 * i]! / n;
    my += km[3 * i + 1]! / n;
  }
  let best = 0;
  let bestF = 0;
  const STEPS = 1000;
  for (let j = 0; j <= STEPS; j++) {
    const f = 1 / 100 + ((1 / 5 - 1 / 100) * j) / STEPS; // turns a year
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * f * t[i]!) / YEAR_S;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const x = km[3 * i]! - mx;
      const y = km[3 * i + 1]! - my;
      re += x * c + y * s;
      im += y * c - x * s;
    }
    const p = re * re + im * im;
    if (p > best) {
      best = p;
      bestF = f;
    }
  }
  return 1 / bestF;
}

/** "Barycentre, 1.23 solar radii from the Sun's centre". */
export const wobbleLabel = (km: number): string =>
  `Barycentre, ${(km / BODIES[10].radiusKm).toFixed(2)} solar radii from the Sun's centre`;
