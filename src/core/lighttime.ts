// T-220 (VN-INF-015, VN-INF-016, VN-SCN-013): light travel. The one-way light-time from Earth's centre to an object
// (Newtonian: no light deflection, no aberration), the moment of Earth's history whose light a star receives now,
// and the spheres of light that left Earth at a date (the user's, and the radio bubble since 1936). Pure: no three.js
// or DOM.

import { C_KM_S } from "./constants.ts";
import type { Ephemeris, EvalStatus } from "./ephem/ephemeris.ts";
import { EXO_HOSTS } from "./exoplanets.ts";
import { LY_PC, NEIGHBOURS, neighbourPc, type Neighbour } from "./neighbours.ts";
import { PC_KM } from "./sky/gaia.ts";
import { parseUtc } from "./time/scales.ts";

/** Julian year, s: a light-year is the distance light travels in one (IAU). */
export const JULIAN_YEAR_S = 365.25 * 86_400;
/** One light-year, km. */
export const LY_KM = C_KM_S * JULIAN_YEAR_S;

/** The iteration stops when tau changes by less than this, s (VN-INF-015: 1 microsecond). */
const TOL_S = 1e-6;
const MAX_ITER = 8;

/**
 * VN-INF-015: one-way light-time tau (s) from an observer at `obs` (x, y, z km, heliocentric, at t) to object `id`, so
 * that |r(t - tau) - obs| = c tau; the object's state at t - tau is written to `out`. Returns the status of the last
 * evaluation and tau (NaN where it was not "ok"). Uses the ephemeris's state(), which asks for missing chunks.
 */
export function lightTime(
  eph: Ephemeris,
  id: number,
  t: number,
  obs: ArrayLike<number>,
  out: Float64Array,
): { status: EvalStatus; tau: number } {
  let tau = 0;
  for (let i = 0; i < MAX_ITER; i++) {
    const st = eph.state(id, t - tau, out);
    if (st !== "ok") return { status: st, tau: Number.NaN };
    const next = Math.hypot(out[0]! - obs[0]!, out[1]! - obs[1]!, out[2]! - obs[2]!) / C_KM_S;
    const done = Math.abs(next - tau) < TOL_S;
    tau = next;
    if (done) break;
  }
  const st = eph.state(id, t - tau, out);
  return { status: st, tau: st === "ok" ? tau : Number.NaN };
}

const J2000_YEAR = 2000.0013689; // 2000-01-01T12:00 TDB as a decimal year (0.5 day into 2000)

/** The decimal (Julian) year of a TDB time, accurate to well under a day near the present. */
export const decimalYear = (tdb: number): number => J2000_YEAR + tdb / JULIAN_YEAR_S;

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
/** Beyond this many years back, the text gives years ago instead of a calendar year. */
const YEARS_AGO_FROM = 10_000;

/**
 * VN-INF-016: when the light reaching something `ly` light-years from Earth at TDB `t` left Earth: "2022", "1776",
 * "about 480 BCE", or "about 26,000 years ago". A year is light's one Julian year per light-year.
 */
export function emittedText(t: number, ly: number): string {
  if (ly > YEARS_AGO_FROM) return `about ${WHOLE.format(Math.round(ly / 100) * 100)} years ago`;
  const y = Math.floor(decimalYear(t) - ly);
  // astronomical year 0 is 1 BCE
  return y >= 1 ? `${y}` : `${1 - y} BCE`;
}

/** A star's distance in light-years from its parallax. */
export const starLy = (s: Neighbour): number => neighbourPc(s) * LY_PC;

/** VN-SCN-013: the first high-power television broadcast, the Berlin Olympic Games' opening (TDB s). */
export const RADIO_FROM = parseUtc("1936-08-01T00:00:00Z");
/** VN-SCN-013: the light sphere's date when the user has picked none. */
export const DEFAULT_LIGHT_FROM = parseUtc("2000-01-01T00:00:00Z");

/** VN-SCN-013: radius (km) at TDB t of the sphere of light that left Earth at TDB `from`; 0 before it. */
export const sphereRadiusKm = (t: number, from: number): number => Math.max(0, t - from) * C_KM_S;

export interface Reached {
  readonly id: number;
  readonly name: string;
  readonly ly: number;
  /** When the light got there, TDB s. */
  readonly at: number;
}

/** The named neighbour stars (companions left to their primary) and the exoplanet hosts, nearest first. */
const STARS: readonly Neighbour[] = [...NEIGHBOURS.filter((s) => s.primary === undefined), ...EXO_HOSTS].sort(
  (a, b) => b.plxMas - a.plxMas,
);

/** VN-SCN-013: the stars inside the sphere of light from `from` at t, nearest first. */
export function starsReached(t: number, from: number): Reached[] {
  const r = sphereRadiusKm(t, from);
  const out: Reached[] = [];
  for (const s of STARS) {
    const km = neighbourPc(s) * PC_KM;
    if (km > r) break;
    out.push({ id: s.id, name: s.name, ly: starLy(s), at: from + km / C_KM_S });
  }
  return out;
}
