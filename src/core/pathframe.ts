import { SUN_GALACTIC_ECL } from "./galactic";
import { isMoon, moonParent } from "./moons.ts";

// VN-SCN-014, VN-SCN-015: paths seen from a chosen body. A point of an object's path at time t' is taken relative to
// the centre's position at t' (r_obj(t') - r_centre(t')); co-rotating, it is also expressed in axes that turn with the
// line from the centre's primary to the centre (x from primary to centre, z along their relative orbital angular
// momentum, y = z x x, all at t'). The scene draws those frame coordinates about the centre's drawn place and, turning,
// in the axes of the time shown. Pure; allocates nothing per call.

/** The Sun's Horizons ID: positions are heliocentric, so the Sun is at the origin at rest. */
export const SUN = 10;

/** VN-SCN-014: bodies the paths may be centred on, in the order offered. */
export const PATH_CENTRES: readonly number[] = [199, 299, 399, 301, 499, 599, 699, 799, 899];

/**
 * VN-SCN-033: the Galaxy as a centre (no Horizons ID): the paths as seen by someone at rest about its centre, with the
 * Sun moving at SUN_GALACTIC. Frame coordinates are the object's place about the Sun plus that motion times TDB, so
 * they do not depend on the time shown; the Sun then is at galaxyShift.
 */
export const GALAXY = 0;

/** Where the Sun is in the Galaxy's frame at TDB t, km (ecliptic axes; the origin is its place at J2000). */
export function galaxyShift(t: number, out: Float64Array, o = 0): Float64Array {
  for (let i = 0; i < 3; i++) out[o + i] = SUN_GALACTIC_ECL[i]! * t;
  return out;
}

/** The centres a shared link may name. */
export const isPathCentre = (id: number): boolean => id === GALAXY || PATH_CENTRES.includes(id);

/** The chosen frame: centre null is the default heliocentric view (paths as they are). */
export interface PathFrame {
  centre: number | null;
  rotating: boolean;
}

export const NO_FRAME: PathFrame = { centre: null, rotating: false };

/**
 * T-243 (VN-CAT-013): Earth's companions, whose paths make sense in the frame turning with Earth: the quasi-moon
 * Kamo'oalewa, the 2024 minimoon 2024 PT5, Cruithne's horseshoe and the Earth Trojans Ushas (2010 TK7) and 2020 XL5.
 */
export const EARTH_COMPANIONS: ReadonlySet<number> = new Set([20469219, 54466137, 20003753, 20706765, 20614689]);

/** The frame the panel offers for a companion: Earth, turning with the Sun-Earth line. */
export const EARTH_TURNING: PathFrame = { centre: 399, rotating: true };

/** The body a centre turns about: Earth for the Moon, the planet for its other moons, the Sun otherwise. */
export function primaryOf(centre: number): number {
  if (centre === 301) return 399;
  if (isMoon(centre)) return moonParent(centre);
  return SUN;
}

/** Writes the state (x, y, z km, vx, vy, vz km/s) of `id` at TDB t into out[o..o+5]; false when there is none. */
export type StateOf = (id: number, t: number, out: Float64Array, o: number) => boolean;

/**
 * VN-SCN-015: the co-rotating axes from the primary's and the centre's states, as three unit rows (x, y, z) into
 * out[0..8]. False when the pair has no orbital motion to define them.
 */
export function rotatingAxes(primary: ArrayLike<number>, centre: ArrayLike<number>, out: Float64Array): boolean {
  const rx = centre[0]! - primary[0]!;
  const ry = centre[1]! - primary[1]!;
  const rz = centre[2]! - primary[2]!;
  const vx = centre[3]! - primary[3]!;
  const vy = centre[4]! - primary[4]!;
  const vz = centre[5]! - primary[5]!;
  const d = Math.hypot(rx, ry, rz);
  let hx = ry * vz - rz * vy;
  let hy = rz * vx - rx * vz;
  let hz = rx * vy - ry * vx;
  const h = Math.hypot(hx, hy, hz);
  if (!(d > 0) || !(h > 0)) return false;
  const ux = rx / d;
  const uy = ry / d;
  const uz = rz / d;
  hx /= h;
  hy /= h;
  hz /= h;
  out[0] = ux;
  out[1] = uy;
  out[2] = uz;
  out[3] = hy * uz - hz * uy;
  out[4] = hz * ux - hx * uz;
  out[5] = hx * uy - hy * ux;
  out[6] = hx;
  out[7] = hy;
  out[8] = hz;
  return true;
}

/** out[o..o+2] = axes (rows) times (p - c), or p - c without axes. */
export function intoFrame(
  p: ArrayLike<number>,
  c: ArrayLike<number>,
  axes: ArrayLike<number> | null,
  out: Float64Array,
  o = 0,
): Float64Array {
  const dx = p[0]! - c[0]!;
  const dy = p[1]! - c[1]!;
  const dz = p[2]! - c[2]!;
  if (!axes) {
    out[o] = dx;
    out[o + 1] = dy;
    out[o + 2] = dz;
    return out;
  }
  for (let i = 0; i < 3; i++) out[o + i] = axes[3 * i]! * dx + axes[3 * i + 1]! * dy + axes[3 * i + 2]! * dz;
  return out;
}

/** out[o..o+2] = anchor + axes^T v (the inverse of intoFrame about the anchor), or anchor + v without axes. */
export function outOfFrame(
  v: ArrayLike<number>,
  anchor: ArrayLike<number>,
  axes: ArrayLike<number> | null,
  out: Float64Array,
  o = 0,
  vo = 0,
): Float64Array {
  const x = v[vo]!;
  const y = v[vo + 1]!;
  const z = v[vo + 2]!;
  for (let k = 0; k < 3; k++)
    out[o + k] =
      anchor[k]! + (axes ? axes[k]! * x + axes[3 + k]! * y + axes[6 + k]! * z : k === 0 ? x : k === 1 ? y : z);
  return out;
}

const sObj = new Float64Array(6);
const sCen = new Float64Array(6);
const sPri = new Float64Array(6);
const sAxes = new Float64Array(9);

function stateOrSun(stateOf: StateOf, id: number, t: number, out: Float64Array): boolean {
  if (id === SUN) {
    out.fill(0);
    return true;
  }
  return stateOf(id, t, out, 0);
}

/**
 * The axes of `frame` at t into out[0..8] (identity rows when not rotating). False when a state is missing or the
 * frame has no centre.
 */
export function frameAxes(stateOf: StateOf, frame: PathFrame, t: number, out: Float64Array): boolean {
  if (frame.centre === null) return false;
  if (!frame.rotating || frame.centre === GALAXY) {
    out.fill(0, 0, 9);
    out[0] = out[4] = out[8] = 1;
    return true;
  }
  if (!stateOrSun(stateOf, frame.centre, t, sCen)) return false;
  if (!stateOrSun(stateOf, primaryOf(frame.centre), t, sPri)) return false;
  return rotatingAxes(sPri, sCen, out);
}

/**
 * VN-SCN-014, VN-SCN-015: the point of object `id`'s path at t in `frame`'s coordinates into out[o..o+2]. False when
 * a state is missing (chunks loading, outside coverage) or the frame has no centre.
 */
export function pathPoint(
  stateOf: StateOf,
  id: number,
  t: number,
  frame: PathFrame,
  out: Float64Array,
  o = 0,
): boolean {
  if (frame.centre === null) return false;
  if (!stateOrSun(stateOf, id, t, sObj)) return false;
  if (frame.centre === GALAXY) {
    galaxyShift(t, out, o);
    for (let i = 0; i < 3; i++) out[o + i]! += sObj[i]!;
    return true;
  }
  if (!stateOrSun(stateOf, frame.centre, t, sCen)) return false;
  if (!frame.rotating) {
    intoFrame(sObj, sCen, null, out, o);
    return true;
  }
  if (!stateOrSun(stateOf, primaryOf(frame.centre), t, sPri)) return false;
  if (!rotatingAxes(sPri, sCen, sAxes)) return false;
  intoFrame(sObj, sCen, sAxes, out, o);
  return true;
}
