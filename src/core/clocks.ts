// T-282 (VN-INF-024): a spacecraft's clock against Earth's. In the weak field of the solar system a clock runs slow,
// against time far from everything, by (U + v^2/2)/c^2: U the gravitational potential where it is (GM/r of the Sun,
// planets and Moon) and v its speed about the solar system's centre of mass. TT is the time of clocks at sea level
// on Earth, slowed by the same sum at Earth's centre and by L_G for Earth's own gravity and spin (IAU 2000 Resolution
// B1.9), which is how a clock on Earth gains nothing on it. What a craft's clock gains is the difference of the two;
// terms of order c^-4 (1e-16) and the bodies not listed are left out. Pure: no three.js or DOM.

import { BODIES, C_KM_S, type BodyId } from "./constants.ts";

/** 1 - d(TT)/d(TCG), exact by definition: IAU 2000 Resolution B1.9. */
export const L_G = 6.969290134e-10;

const C2 = C_KM_S * C_KM_S;
const SUN = 10;
const EARTH = 399;
const SOURCES = Object.values(BODIES);
const EARTH_AT = SOURCES.findIndex((b) => b.horizonsId === EARTH);
const SUN_AT = SOURCES.findIndex((b) => b.horizonsId === SUN);

/** The bodies whose gravity is counted. */
export const CLOCK_BODIES: readonly BodyId[] = SOURCES.map((b) => b.horizonsId);

/** Writes the state (km, km/s, one inertial-axes frame for all) of an object into out[o..o+5]; false where it has none. */
export type StateOf = (id: number, t: number, out: Float64Array, o: number) => boolean;

export interface ClockRate {
  /** Seconds gained on TT per second; negative where the clock loses. */
  rate: number;
  /** The shortest time in which the clock could close in on a body, s: how fast the rate can change. */
  scaleS: number;
}

export const createClockRate = (): ClockRate => ({ rate: 0, scaleS: Infinity });

const src = new Float64Array(6 * SOURCES.length);
const placed = new Uint8Array(SOURCES.length);
const own = new Float64Array(6);
/** The solar system's centre of mass's velocity. */
const centre = new Float64Array(3);

/** Reads the bodies at t; false without the Sun or Earth. */
function readBodies(stateOf: StateOf, t: number): boolean {
  let gm = 0;
  centre.fill(0);
  for (let i = 0; i < SOURCES.length; i++) {
    placed[i] = stateOf(SOURCES[i]!.horizonsId, t, src, 6 * i) ? 1 : 0;
    if (!placed[i]) continue;
    const m = SOURCES[i]!.gmKm3S2;
    gm += m;
    for (let k = 0; k < 3; k++) centre[k] = centre[k]! + m * src[6 * i + 3 + k]!;
  }
  for (let k = 0; k < 3; k++) centre[k] = centre[k]! / gm;
  return placed[SUN_AT] === 1 && placed[EARTH_AT] === 1;
}

/** (U + v^2/2)/c^2 at state s, body `self` left out of U; the time scale goes to `out`. */
function slowing(s: Float64Array, o: number, self: number, out: ClockRate | null): number {
  let u = 0;
  let scale = Infinity;
  for (let i = 0; i < SOURCES.length; i++) {
    if (!placed[i] || i === self) continue;
    const j = 6 * i;
    const r = Math.hypot(s[o]! - src[j]!, s[o + 1]! - src[j + 1]!, s[o + 2]! - src[j + 2]!);
    u += SOURCES[i]!.gmKm3S2 / r;
    if (out) {
      const v = Math.hypot(s[o + 3]! - src[j + 3]!, s[o + 4]! - src[j + 4]!, s[o + 5]! - src[j + 5]!);
      if (v > 0) scale = Math.min(scale, r / v);
    }
  }
  if (out) out.scaleS = scale;
  const v2 = (s[o + 3]! - centre[0]!) ** 2 + (s[o + 4]! - centre[1]!) ** 2 + (s[o + 5]! - centre[2]!) ** 2;
  return (u + v2 / 2) / C2;
}

const earthSlowing = (): number => slowing(src, 6 * EARTH_AT, EARTH_AT, null) + L_G;

/** How much slower than time far from everything (TCB) a clock on the object runs; NaN where it has no position. */
export function properSlowing(stateOf: StateOf, id: number, t: number): number {
  if (!readBodies(stateOf, t)) return Number.NaN;
  if (id === EARTH) return earthSlowing();
  return stateOf(id, t, own, 0) ? slowing(own, 0, -1, null) : Number.NaN;
}

/** The craft's clock against TT at t; false (out untouched or partly written) where a position is missing. */
export function clockRate(stateOf: StateOf, id: number, t: number, out: ClockRate): boolean {
  if (!readBodies(stateOf, t)) return false;
  if (id === EARTH) {
    out.rate = 0;
    out.scaleS = Infinity;
    return true;
  }
  if (!stateOf(id, t, own, 0)) return false;
  out.rate = earthSlowing() - slowing(own, 0, -1, out);
  return true;
}

/** The longest step, s: Earth's own year and month are followed. */
const MAX_STEP_S = 5 * 86_400;
const MIN_STEP_S = 1;
/** A step as a share of the time scale: half a radian of an orbit, where Simpson's rule errs by parts in 1e5. */
const STEP_SHARE = 0.5;
const STEPS_A_SLICE = 1000;

/**
 * Seconds gained from `from` to `to` (TDB s) by Simpson's rule, or null where a position is missing even after `load`.
 * `onProgress` is awaited every so often with the share done; it may throw to stop.
 */
export async function integrateClock(
  rateAt: (t: number, out: ClockRate) => boolean,
  from: number,
  to: number,
  { load, onProgress }: { load?: (t: number) => Promise<void>; onProgress?: (share: number) => Promise<void> } = {},
): Promise<number | null> {
  const r = createClockRate();
  const at = async (t: number): Promise<boolean> => {
    if (rateAt(t, r)) return true;
    if (!load) return false;
    await load(t);
    return rateAt(t, r);
  };
  if (!(rateAt(from, r) || (await at(from)))) return null;
  let t = from;
  let sum = 0;
  let a = r.rate;
  for (let n = 1; t < to; n++) {
    const next = Math.min(to, t + Math.min(MAX_STEP_S, Math.max(MIN_STEP_S, STEP_SHARE * r.scaleS)));
    const mid = (t + next) / 2;
    if (!(rateAt(mid, r) || (await at(mid)))) return null;
    const m = r.rate;
    if (!(rateAt(next, r) || (await at(next)))) return null;
    sum += ((next - t) / 6) * (a + 4 * m + r.rate);
    a = r.rate;
    t = next;
    if (onProgress && n % STEPS_A_SLICE === 0) await onProgress((t - from) / (to - from));
  }
  return sum;
}
