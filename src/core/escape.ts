import { AU_KM, BODIES } from "./constants.ts";
import type { Ephemeris } from "./ephem/ephemeris.ts";
import { JULIAN_YEAR_S } from "./lighttime.ts";
import { BARYCENTRE_ID } from "./wobble.ts";

// T-284 (VN-SCN-028): where the five escaping probes go. Each last stored Horizons state is turned into the asymptote
// of its hyperbola about the solar system's barycentre, and the probe follows it as a straight line. The stars' and
// the Galaxy's pull are left out: over 100,000 years they matter less than the width of the drawn line.
// The encounters are published ones (Bailer-Jones and Farnocchia 2019, RNAAS 3, 59, arXiv:1912.03503, Table 1; the
// medians). That paper leaves New Horizons out, so it has none here.
// Pure: no three.js or DOM. Positions km, ecliptic J2000.

export const ESCAPE_SPAN_YEARS = 100_000;

/** The year the paper counts its encounter times from. */
export const ENCOUNTER_EPOCH_YEAR = 2019;

export interface Encounter {
  readonly star: string;
  /** Thousands of years from ENCOUNTER_EPOCH_YEAR. */
  readonly kyr: number;
  /** Separation of the probe and the star then, parsecs. */
  readonly pc: number;
}

export interface EscapingProbe {
  readonly id: number;
  readonly name: string;
  /** In order of time. */
  readonly encounters: readonly Encounter[];
}

export const ESCAPING_PROBES: readonly EscapingProbe[] = [
  {
    id: -31,
    name: "Voyager 1",
    encounters: [
      { star: "Proxima Centauri", kyr: 16.7, pc: 1.072 },
      { star: "Gliese 445", kyr: 44.0, pc: 0.575 },
      { star: "TYC 3135-52-1", kyr: 302.7, pc: 0.296 },
    ],
  },
  {
    id: -32,
    name: "Voyager 2",
    encounters: [
      { star: "Proxima Centauri", kyr: 20.3, pc: 0.878 },
      { star: "Ross 248", kyr: 42.0, pc: 0.529 },
    ],
  },
  {
    id: -23,
    name: "Pioneer 10",
    encounters: [
      { star: "Ross 248", kyr: 33.8, pc: 1.041 },
      { star: "Proxima Centauri", kyr: 34.1, pc: 1.013 },
      { star: "HIP 117795", kyr: 90.0, pc: 0.231 },
    ],
  },
  {
    id: -24,
    name: "Pioneer 11",
    encounters: [
      { star: "Proxima Centauri", kyr: 18.3, pc: 1.04 },
      { star: "Gliese 445", kyr: 46.5, pc: 0.586 },
      { star: "TYC 992-192-1", kyr: 928.3, pc: 0.245 },
    ],
  },
  { id: -98, name: "New Horizons", encounters: [] },
];

/** GM of the Sun and the planets together, km^3/s^2: what a probe far outside them all falls back toward. */
export const SYSTEM_GM = Object.values(BODIES).reduce((s, b) => s + b.gmKm3S2, 0);

export interface Asymptote {
  /** TDB seconds since J2000 of the state it starts from. */
  t: number;
  /** Position then, km from the centre the state is relative to. */
  from: Float64Array;
  /** Unit direction of the outgoing asymptote. */
  dir: Float64Array;
  /** Speed at infinity, km/s. */
  speed: number;
}

/** The outgoing asymptote of an unbound state (km, km/s) about GM `mu`; null when it is bound. */
export function asymptote(t: number, s: ArrayLike<number>, mu: number): Asymptote | null {
  const r = [s[0]!, s[1]!, s[2]!];
  const v = [s[3]!, s[4]!, s[5]!];
  const rl = Math.hypot(r[0]!, r[1]!, r[2]!);
  const v2 = v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2;
  const c3 = v2 - (2 * mu) / rl;
  if (!(c3 > 0)) return null;
  const vinf = Math.sqrt(c3);
  const h = cross(r, v);
  const vxh = cross(v, h);
  const e = r.map((x, i) => vxh[i]! / mu - x / rl);
  // v_inf = vinf * (vinf / mu * (h x e) - e) / (1 + h^2 vinf^2 / mu^2)
  const hxe = cross(h, e);
  const k = vinf / mu;
  const d = e.map((x, i) => k * hxe[i]! - x);
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  return { t, from: Float64Array.from(r), dir: Float64Array.from(d, (x) => x / l), speed: vinf };
}

function cross(a: readonly number[], b: readonly number[]): number[] {
  return [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
}

/** Position on the asymptote's straight line at TDB `t`, km. */
export function asymptotePosition(a: Asymptote, t: number, out: Float64Array): Float64Array {
  const s = a.speed * (t - a.t);
  for (let i = 0; i < 3; i++) out[i] = a.from[i]! + s * a.dir[i]!;
  return out;
}

/**
 * Distances along a long line from its near end, 0 then doubling from `first` to `length`: one segment reaching light
 * years from a camera beside its near end is lost to float32 rounding where the GPU clips it.
 */
export function lineSteps(first: number, length: number): number[] {
  const out = [0];
  for (let s = first; s < length; s *= 2) out.push(s);
  out.push(length);
  return out;
}

/** The probe's asymptote about the barycentre from its last stored state (loads that state); null when missing. */
export async function probeAsymptote(eph: Ephemeris, id: number): Promise<Asymptote | null> {
  const span = eph.has(id) ? eph.coverage(id) : null;
  if (!span) return null;
  await eph.load(span.end, [id, BARYCENTRE_ID]);
  const s = new Float64Array(6);
  const b = new Float64Array(6);
  if (eph.state(id, span.end, s) !== "ok" || eph.state(BARYCENTRE_ID, span.end, b) !== "ok") return null;
  for (let i = 0; i < 6; i++) s[i]! -= b[i]!;
  return asymptote(span.end, s, SYSTEM_GM);
}

/** TDB seconds of an encounter. */
export const encounterTdb = (e: Encounter): number => (ENCOUNTER_EPOCH_YEAR - 2000 + e.kyr * 1000) * JULIAN_YEAR_S;

const N = new Intl.NumberFormat("en-US");
const LY_PER_PC = 3.261_563_777;

/** An encounter's calendar year to the nearest hundred, "46,000". */
export const encounterYear = (e: Encounter): string =>
  N.format(Math.round((ENCOUNTER_EPOCH_YEAR + e.kyr * 1000) / 100) * 100);

/** "Gliese 445 · 1.9 ly away, about the year 46,000". */
export const encounterLabel = (e: Encounter): string =>
  `${e.star} · ${(e.pc * LY_PER_PC).toFixed(1)} ly away, about the year ${encounterYear(e)}`;

/** How far a straight line reaches at `speed` km/s in `years`, AU. */
export const reachAu = (speed: number, years: number): number => (speed * years * JULIAN_YEAR_S) / AU_KM;
