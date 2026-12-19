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
const ex = new Float64Array(3);

/** A spacecraft's place in Stonyhurst heliographic coordinates (degrees): Earth's direction at longitude 0, west
 * (the way the Sun turns) positive, latitude from the solar equator (T-264: the STEREO images' HGLN_OBS, HGLT_OBS). */
export interface Observer {
  lon: number;
  lat: number;
}

/**
 * The row-major 3x3 matrix taking a direction from the Sun's centre in scene axes at TDB t (the time shown) to the
 * image coordinates of that same solar surface point at TDB ti (the image time), as seen from Earth or (T-264) from
 * `observer`, a spacecraft elsewhere: x to the observer's right (solar west), y solar north as seen, z toward the
 * observer; a point lies on the imaged hemisphere when z > 0, and its
 * place in the image (in solar radii from the disc centre) is (x, y). Scene axes are ecliptic (x, z, -y).
 */
export function imageMatrix(ti: number, t: number, out: Float64Array, observer?: Observer): Float64Array {
  bodyToEcliptic(10, ti, Ri);
  bodyToEcliptic(10, t, Rt);
  earthDirection(ti, ob);
  if (observer) {
    // T-264 (VN-EXT-035): Stonyhurst axes at ti: z the pole (Ri column 2), x toward Earth in the equator, y = z cross x
    const p0 = Ri[2]!;
    const p1 = Ri[5]!;
    const p2 = Ri[8]!;
    const pe = p0 * ob[0]! + p1 * ob[1]! + p2 * ob[2]!;
    ex[0] = ob[0]! - pe * p0;
    ex[1] = ob[1]! - pe * p1;
    ex[2] = ob[2]! - pe * p2;
    const nx = Math.hypot(ex[0]!, ex[1]!, ex[2]!);
    for (let k = 0; k < 3; k++) ex[k] = ex[k]! / nx;
    const lon = observer.lon * DEG;
    const lat = observer.lat * DEG;
    const cx = Math.cos(lat) * Math.cos(lon);
    const cy = Math.cos(lat) * Math.sin(lon);
    const cz = Math.sin(lat);
    // y axis = p cross ex
    const y0 = p1 * ex[2]! - p2 * ex[1]!;
    const y1 = p2 * ex[0]! - p0 * ex[2]!;
    const y2 = p0 * ex[1]! - p1 * ex[0]!;
    ob[0] = cx * ex[0]! + cy * y0 + cz * p0;
    ob[1] = cx * ex[1]! + cy * y1 + cz * p1;
    ob[2] = cx * ex[2]! + cy * y2 + cz * p2;
  }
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

// T-204 (VN-EXT-009, D-033): the whole sphere from two images, the second taken about half a synodic rotation from the
// first. A point takes each image by how squarely that image saw it (z, the cosine from that image's centre): the
// weight rises from 0 near the image's limb (WEIGHT_START_Z) to 1 at WEIGHT_FULL_Z, where the image is no longer foreshortened; where
// both see it the two share it in proportion; what neither sees well (the poles, a gap between the hemispheres) is
// the plain Sun in the view's colour. The shader in src/scene/sun/SunImage.tsx does the same per fragment.

/** z below which an image is not used: its last few degrees before the limb, where 171 Angstrom images brighten. */
export const WEIGHT_START_Z = 0.08;
/** z from an image's centre at which it takes a point fully. */
export const WEIGHT_FULL_Z = 0.35;

const smooth = (e0: number, e1: number, x: number): number => {
  const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
};

export function blendWeights(zFront: number, zBack: number): { front: number; back: number; base: number } {
  const { w, base } = blendWeightsN([zFront, zBack]);
  return { front: w[0]!, back: w[1]!, base };
}

/** T-264 (VN-EXT-035): the same for any number of images (SDO, STEREO-A and STEREO-B), each by its own z. */
export function blendWeightsN(z: readonly number[]): { w: number[]; base: number } {
  const w = z.map((v) => smooth(WEIGHT_START_Z, WEIGHT_FULL_Z, v));
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum >= 1) return { w: w.map((v) => v / sum), base: 0 };
  return { w, base: 1 - sum };
}

/** Linear limb-darkening coefficient of the visible photosphere (I(mu) / I(1) = 1 - u (1 - mu)). */
export const LIMB_U_VISIBLE = 0.6;

/**
 * Brightness relative to the disc centre at mu (the cosine between the surface normal and the line of sight) for a
 * linear law with coefficient u: LIMB_U_VISIBLE for HMI images, DISC.limbDarkening for a disc drawn from a region
 * summary, 0 for the optically thin 171 Angstrom corona. The images carry the darkening of the observer's view; the
 * shader divides it out and applies it again for the camera's.
 */
export function limbDarkening(mu: number, u: number): number {
  return 1 - u * (1 - Math.min(1, Math.max(0, mu)));
}

/**
 * The mean colour (sRGB bytes, 0..255) of the middle of a Sun image's disc, within half the disc radius: the colour of
 * the plain Sun where no image covers a point. `diskFraction` is the disc radius over the image half-width.
 */
export function discColour(rgba: ArrayLike<number>, size: number, diskFraction: number): [number, number, number] {
  const r = 0.5 * diskFraction;
  let n = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  for (let j = 0; j < size; j++) {
    const y = ((j + 0.5) / size) * 2 - 1;
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1;
      if (x * x + y * y > r * r) continue;
      const k = 4 * (j * size + i);
      sr += rgba[k]!;
      sg += rgba[k + 1]!;
      sb += rgba[k + 2]!;
      n++;
    }
  }
  return n === 0 ? [0, 0, 0] : [sr / n, sg / n, sb / n];
}

// T-264 (VN-EXT-035): Helioviewer draws STEREO EUVI 171 in its blue colour table and SDO AIA 171 in gold. So the far
// side matches the image it sits beside, a STEREO pixel's intensity (the mean of its channels, which rises steadily
// along the blue table) is scaled so the middle of its disc averages what the SDO image's does, then drawn with the
// AIA 171 table. The shader in src/scene/sun/SunImage.tsx does the same per fragment. The files stay as served.

/** Intensity 0..1 of an sRGB pixel (channels 0..1): the mean of its channels. */
export function pixelIntensity(r: number, g: number, b: number): number {
  return (r + g + b) / 3;
}

/** Where Helioviewer's AIA 171 table turns from orange to white (intensity), and red's slope below it. */
const AIA_KNEE = 0.57;
const AIA_RED_SLOPE = 1.77;
const AIA_GREEN_RATIO = 0.69;

/**
 * Helioviewer's AIA 171 colour (sRGB, 0..1) for an intensity 0..1, fitted to its rendered images (green about 0.69
 * of red and no blue up to the knee, red saturating there; then green and blue rising to white).
 */
export function aia171Colour(s: number, out: Float64Array | number[] = new Float64Array(3)): Float64Array | number[] {
  const x = Math.min(1, Math.max(0, s));
  const up = Math.max(0, (x - AIA_KNEE) / (1 - AIA_KNEE));
  out[0] = Math.min(1, AIA_RED_SLOPE * x);
  out[1] =
    x < AIA_KNEE
      ? AIA_GREEN_RATIO * AIA_RED_SLOPE * x
      : AIA_GREEN_RATIO * AIA_RED_SLOPE * AIA_KNEE + up * (1 - AIA_GREEN_RATIO * AIA_RED_SLOPE * AIA_KNEE);
  out[2] = up;
  return out;
}

/** The gain on a STEREO image's intensity that makes its disc middle (mean sRGB bytes) average the SDO image's. */
export function intensityGain(front: readonly number[], stereo: readonly number[]): number {
  const f = pixelIntensity(front[0]!, front[1]!, front[2]!);
  const s = pixelIntensity(stereo[0]!, stereo[1]!, stereo[2]!);
  return s > 0 ? f / s : 1;
}

/** GLSL of aia171Colour (vec3 aia171(float s)), for the shader. */
export const AIA171_GLSL = `
vec3 aia171(float s) {
  float x = clamp(s, 0.0, 1.0);
  float up = max(0.0, (x - ${AIA_KNEE.toFixed(3)}) / ${(1 - AIA_KNEE).toFixed(3)});
  float g0 = ${(AIA_GREEN_RATIO * AIA_RED_SLOPE).toFixed(4)};
  float g = x < ${AIA_KNEE.toFixed(3)} ? g0 * x : g0 * ${AIA_KNEE.toFixed(3)} + up * (1.0 - g0 * ${AIA_KNEE.toFixed(3)});
  return vec3(min(1.0, ${AIA_RED_SLOPE.toFixed(3)} * x), g, up);
}
`;
