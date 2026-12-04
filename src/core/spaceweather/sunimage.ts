// T-104 (VN-EXT-009): choosing and placing the Helioviewer Sun image. Pure maths for src/scene/sun/SunImage.tsx.

import { bodyToEcliptic } from "../rotation";

/** Index of the time in `times` (sorted ascending) nearest t, or -1 when empty. */
export function nearestIndex(times: ArrayLike<number>, t: number): number {
  const n = times.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  if (lo === n) return n - 1;
  return t - times[lo - 1]! <= times[lo]! - t ? lo - 1 : lo;
}

/**
 * The radius (km) of a camera-facing disc placed `r` km in front of a sphere's centre (toward a camera `d` km from
 * it) that covers exactly the sphere's outline: (d - r) tan(asin(r / d)).
 */
export function outlineRadius(r: number, d: number): number {
  if (d <= r) return r;
  return (r * (d - r)) / Math.sqrt(d * d - r * r);
}

// T-160 (VN-EXT-009, D-031): the image lies on the Sun's sphere, over the hemisphere that faced the observer (SDO in
// Earth orbit, SOHO at L1: both on the Sun-Earth line to well under an image pixel) at the image time, and turns
// with the Sun's IAU rotation model (data/rotation.json, Sun 10) to the time shown.

const DEG = Math.PI / 180;
const CENTURY = 36525 * 86400;

/** The Sun's sidereal rotation period at its IAU prime meridian rate (14.1844000 degrees a day), in days. */
export const SUN_SIDEREAL_DAYS = 360 / 14.1844;

/**
 * The unit direction from the Sun to Earth in ecliptic J2000 at TDB t: the Earth-Moon barycentre from Standish's
 * Keplerian elements (JPL, "Approximate Positions of the Planets", table 1, valid 1800..2050, about 20 arcsec;
 * the barycentre is at most 0.002 degree from Earth as seen from the Sun).
 */
export function earthDirection(t: number, out: Float64Array): Float64Array {
  const T = t / CENTURY;
  const e = 0.01671123 - 0.00004392 * T;
  const inc = (-0.00001531 - 0.01294668 * T) * DEG;
  const L = 100.46457166 + 35999.37244981 * T;
  const varpi = 102.93768193 + 0.32327364 * T;
  const node = 0;
  const w = (varpi - node) * DEG;
  const M = ((((L - varpi) % 360) + 540) % 360) * DEG - Math.PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const xp = Math.cos(E) - e;
  const yp = Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  // node at 0: x = cos w xp - sin w yp; y = (sin w xp + cos w yp) cos i; z = (sin w xp + cos w yp) sin i
  const x = cw * xp - sw * yp;
  const q = sw * xp + cw * yp;
  const r = Math.hypot(xp, yp);
  out[0] = x / r;
  out[1] = (q * ci) / r;
  out[2] = (q * si) / r;
  return out;
}

const Ri = new Float64Array(9);
const Rt = new Float64Array(9);
const ob = new Float64Array(3);
const bx = new Float64Array(3);
const by = new Float64Array(3);
const tmp = new Float64Array(9);

/**
 * The row-major 3x3 matrix taking a direction from the Sun's centre in scene axes at TDB t (the time shown) to the
 * image coordinates of that same solar surface point at TDB ti (the image time): x to the observer's right (solar
 * west), y solar north as seen, z toward the observer; a point lies on the imaged hemisphere when z > 0, and its
 * place in the image (in solar radii from the disc centre) is (x, y). Scene axes are ecliptic (x, z, -y).
 */
export function imageMatrix(ti: number, t: number, out: Float64Array): Float64Array {
  bodyToEcliptic(10, ti, Ri);
  bodyToEcliptic(10, t, Rt);
  earthDirection(ti, ob);
  // y: the pole (Ri column 2) without its part along the line of sight
  const pz = Ri[2]! * ob[0]! + Ri[5]! * ob[1]! + Ri[8]! * ob[2]!;
  by[0] = Ri[2]! - pz * ob[0]!;
  by[1] = Ri[5]! - pz * ob[1]!;
  by[2] = Ri[8]! - pz * ob[2]!;
  const n = Math.hypot(by[0]!, by[1]!, by[2]!);
  for (let k = 0; k < 3; k++) by[k] = by[k]! / n;
  // x = y cross z
  bx[0] = by[1]! * ob[2]! - by[2]! * ob[1]!;
  bx[1] = by[2]! * ob[0]! - by[0]! * ob[2]!;
  bx[2] = by[0]! * ob[1]! - by[1]! * ob[0]!;
  // C = Ri Rt^T (ecliptic now -> ecliptic at ti, for points fixed on the Sun)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      tmp[3 * r + c] = Ri[3 * r]! * Rt[3 * c]! + Ri[3 * r + 1]! * Rt[3 * c + 1]! + Ri[3 * r + 2]! * Rt[3 * c + 2]!;
  // rows: B C, then S^T (scene (a, b, c) = ecliptic (a, -c, b)): ecliptic column 0 <- scene 0, 1 <- -scene 2, 2 <- scene 1
  const rows = [bx, by, ob];
  for (let r = 0; r < 3; r++) {
    const b = rows[r]!;
    const e0 = b[0]! * tmp[0]! + b[1]! * tmp[3]! + b[2]! * tmp[6]!;
    const e1 = b[0]! * tmp[1]! + b[1]! * tmp[4]! + b[2]! * tmp[7]!;
    const e2 = b[0]! * tmp[2]! + b[1]! * tmp[5]! + b[2]! * tmp[8]!;
    out[3 * r] = e0;
    out[3 * r + 1] = e2;
    out[3 * r + 2] = -e1;
  }
  return out;
}
