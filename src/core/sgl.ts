import { AU_KM, BODIES, C_KM_S } from "./constants.ts";
import { JULIAN_YEAR_S } from "./lighttime.ts";

// T-291 (VN-SCL-009): the Sun as a gravitational lens. Light grazing the Sun's edge is bent by 4GM/(c^2 R), so rays
// from a distant star first meet at F = R^2 c^2 / (4 GM) behind the Sun, about 548 AU; rays passing farther out meet
// farther away, so the focus is a line running outward from there, opposite the star. Pure.

const SUN = BODIES[10];

/** Where rays passing the Sun's centre at `b` km meet, km. */
export const focalKm = (b: number): number => (b * b * C_KM_S * C_KM_S) / (4 * SUN.gmKm3S2);

/** The nearest focus: rays grazing the Sun's edge. */
export const SGL_KM = focalKm(SUN.radiusKm);
export const SGL_AU = SGL_KM / AU_KM;

/** The star the lens looks at until another is chosen: Proxima Centauri (data/neighbours.json). */
export const DEFAULT_LENS_STAR = 9_000_001;

/** Nearer than this a probe's speed is still changing: no arrival is worked out from it, AU. */
const COASTING_AU = 30;

/**
 * TDB seconds when a probe with heliocentric state `s` (km, km/s) at `t` is SGL_KM from the Sun, at its speed then
 * along its straight line; null when it is not coasting outward beyond the planets. A probe already past gives a time
 * before `t`.
 */
export function sglArrival(t: number, s: ArrayLike<number>): number | null {
  const r2 = s[0]! ** 2 + s[1]! ** 2 + s[2]! ** 2;
  const rv = s[0]! * s[3]! + s[1]! * s[4]! + s[2]! * s[5]!;
  const v2 = s[3]! ** 2 + s[4]! ** 2 + s[5]! ** 2;
  if (!(r2 > (COASTING_AU * AU_KM) ** 2) || !(rv > 0)) return null;
  // |r + v dt| = F, the later root
  return t + (-rv + Math.sqrt(rv * rv + v2 * (SGL_KM * SGL_KM - r2))) / v2;
}

/** The calendar year of a TDB time. */
export const yearOf = (tdb: number): number => Math.floor(2000 + tdb / JULIAN_YEAR_S);
