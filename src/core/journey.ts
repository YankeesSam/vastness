// T-143 (VN-SCL-006): the facts the "How vast is it?" walkthrough tells on its way to the nearest star: the distances
// of Proxima Centauri and Alpha Centauri A (SIMBAD parallaxes, data/neighbours.json) and how long light, Voyager 1 at
// its speed at the shown time, and Parker Solar Probe at its peak speed would take to cover them. The speeds come
// from the shipped ephemeris (heliocentric), not typed in. Parker's peak is searched for around its perihelion of
// 2024-12-24 (the first at 9.86 solar radii, the closest of the mission). Pure: no three.js or DOM.

import { C_KM_S } from "./constants.ts";
import type { Ephemeris } from "./ephem/ephemeris.ts";
import { LY_PC, NEIGHBOURS, neighbourPc } from "./neighbours.ts";
import { parseUtc } from "./time/scales.ts";

const SUN = 10;
const VOYAGER_1 = -31;
const PARKER = -96;
/** Julian year, s. */
const YEAR_S = 365.25 * 86_400;
/** Light-year, km. */
const LY_KM = C_KM_S * YEAR_S;

/** Around Parker Solar Probe's perihelion of 2024-12-24, TDB s since J2000. */
export const PARKER_PERIHELION_WINDOW = {
  start: parseUtc("2024-12-22T00:00:00Z"),
  end: parseUtc("2024-12-27T00:00:00Z"),
} as const;

export interface JourneyFacts {
  proximaLy: number;
  alphaLy: number;
  /** Voyager 1's speed relative to the Sun at the asked time (clamped into its coverage), km/s. */
  voyagerKmS: number;
  /** Parker Solar Probe's peak speed relative to the Sun, km/s, and when (TDB s since J2000). */
  parkerKmS: number;
  parkerAt: number;
}

const a = new Float64Array(6);
const b = new Float64Array(6);

/** Speed relative to the Sun, km/s; null when the chunks are not loaded or t is outside the coverage. */
export function heliocentricSpeedKmS(eph: Ephemeris, id: number, t: number): number | null {
  if (eph.state(id, t, a) !== "ok" || eph.state(SUN, t, b) !== "ok") return null;
  return Math.hypot(a[3]! - b[3]!, a[4]! - b[4]!, a[5]! - b[5]!);
}

/** Years to cover `ly` light-years at `kmS`. */
export const travelYears = (ly: number, kmS: number): number => (ly * LY_KM) / kmS / YEAR_S;

/** "4.25 years" under ten, "about 74,000 years" (two significant figures) above. */
export function yearsText(y: number): string {
  if (y < 10) return `${y.toFixed(2)} years`;
  const p = 10 ** (Math.floor(Math.log10(y)) - 1);
  return `about ${(Math.round(y / p) * p).toLocaleString("en-US")} years`;
}

const lyOf = (name: string): number => {
  const s = NEIGHBOURS.find((x) => x.name === name);
  if (!s) throw new Error(`journey: no neighbour ${name}`);
  return neighbourPc(s) * LY_PC;
};

async function speedAt(eph: Ephemeris, id: number, t: number): Promise<number> {
  await eph.load(t, [SUN, id]);
  const v = heliocentricSpeedKmS(eph, id, t);
  if (v === null) throw new Error(`journey: no state for ${id} at ${t}`);
  return v;
}

/** Peak heliocentric speed in [t0, t1]: a 10-minute scan, then golden-section to a second. */
async function peakSpeed(eph: Ephemeris, id: number, t0: number, t1: number): Promise<{ v: number; t: number }> {
  const STEP = 600;
  let best = { v: -1, t: t0 };
  for (let t = t0; t <= t1; t += STEP) {
    const v = await speedAt(eph, id, t);
    if (v > best.v) best = { v, t };
  }
  const g = (Math.sqrt(5) - 1) / 2;
  let lo = best.t - STEP;
  let hi = best.t + STEP;
  while (hi - lo > 1) {
    const m1 = hi - g * (hi - lo);
    const m2 = lo + g * (hi - lo);
    if ((await speedAt(eph, id, m1)) > (await speedAt(eph, id, m2))) hi = m2;
    else lo = m1;
  }
  const t = (lo + hi) / 2;
  return { v: await speedAt(eph, id, t), t };
}

/** The walkthrough's facts for the time `t` (TDB s since J2000). */
export async function journeyFacts(eph: Ephemeris, t: number): Promise<JourneyFacts> {
  const cov = eph.coverage(VOYAGER_1);
  if (!cov) throw new Error("journey: Voyager 1 has no coverage");
  const tv = Math.min(cov.end - 86_400, Math.max(cov.start + 86_400, t));
  const voyagerKmS = await speedAt(eph, VOYAGER_1, tv);
  const parker = await peakSpeed(eph, PARKER, PARKER_PERIHELION_WINDOW.start, PARKER_PERIHELION_WINDOW.end);
  return {
    proximaLy: lyOf("Proxima Centauri"),
    alphaLy: lyOf("Alpha Centauri A"),
    voyagerKmS,
    parkerKmS: parker.v,
    parkerAt: parker.t,
  };
}
