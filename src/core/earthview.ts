import { AU_KM, BODIES } from "./constants.ts";

// VN-INF-011: Earth as seen from another object: its apparent diameter, its visual magnitude from Mallama and
// Hilton 2018 (Astronomy and Computing 25, 10, Eq. 5), whether the naked eye could see it, and how far from the
// Sun it appears. Pure.

const DEG = Math.PI / 180;
const EARTH_RADIUS_KM = BODIES[399].radiusKm;
/** Faintest star the naked eye sees in a dark sky. */
export const NAKED_EYE_LIMIT = 6;

/** V = 5 log10(r d) - 3.99 - 1.060e-3 a + 2.054e-4 a^2; r, d in AU, phase angle a in degrees. */
export function earthMagnitude(rAu: number, dAu: number, phaseDeg: number): number {
  return 5 * Math.log10(rAu * dAu) - 3.99 - 1.06e-3 * phaseDeg + 2.054e-4 * phaseDeg * phaseDeg;
}

export interface EarthSeen {
  /** Distance from the observer to Earth's centre, km. */
  km: number;
  /** Apparent diameter, radians. */
  diameterRad: number;
  /** Sun-Earth-observer angle, degrees. */
  phaseDeg: number;
  magnitude: number;
  nakedEye: boolean;
  /** Earth-observer-Sun angle: how far from the Sun Earth appears, degrees. */
  elongationDeg: number;
}

function angle(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  // atan2 of |a x b| and a . b: accurate near 0 and 180 degrees
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  return Math.atan2(Math.hypot(cx, cy, cz), ax * bx + ay * by + az * bz) / DEG;
}

/** From the observer's, Earth's and the Sun's positions in one frame (x, y, z km first). */
export function earthSeen(obs: ArrayLike<number>, earth: ArrayLike<number>, sun: ArrayLike<number>): EarthSeen {
  const ox = obs[0]! - earth[0]!;
  const oy = obs[1]! - earth[1]!;
  const oz = obs[2]! - earth[2]!;
  const sx = sun[0]! - earth[0]!;
  const sy = sun[1]! - earth[1]!;
  const sz = sun[2]! - earth[2]!;
  const km = Math.hypot(ox, oy, oz);
  const phaseDeg = angle(sx, sy, sz, ox, oy, oz);
  const elongationDeg = angle(-ox, -oy, -oz, sun[0]! - obs[0]!, sun[1]! - obs[1]!, sun[2]! - obs[2]!);
  const magnitude = earthMagnitude(Math.hypot(sx, sy, sz) / AU_KM, km / AU_KM, phaseDeg);
  return {
    km,
    diameterRad: 2 * Math.asin(Math.min(1, EARTH_RADIUS_KM / km)),
    phaseDeg,
    magnitude,
    nakedEye: magnitude <= NAKED_EYE_LIMIT,
    elongationDeg,
  };
}

/** "1.90°", "12.3′", "17.5″", "0.40″". */
export function formatAngle(rad: number): string {
  const deg = rad / DEG;
  if (deg >= 1) return `${deg.toFixed(2)}°`;
  if (deg * 60 >= 1) return `${(deg * 60).toFixed(1)}′`;
  const sec = deg * 3600;
  return sec >= 10 ? `${sec.toFixed(1)}″` : `${sec.toFixed(2)}″`;
}
