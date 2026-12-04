// T-125 (VN-EXT-022): space weather that reads as weather. Pure maths for src/scene/spaceweather/Storms.tsx and
// SolarWind.tsx: a CME as a seeded particle cloud (a bright, turbulent leading edge and a fainter flux-rope body
// behind it, thinning as it expands), a flare's brief brightening, and the ambient solar wind as parcels streaming
// radially out from sources fixed on the turning Sun, so that together they trace the Parker spiral. Allocates
// nothing per call.

import { mulberry32 } from "../heliosphere";
import { bodyToEcliptic } from "../rotation";

const DEG = Math.PI / 180;
const DAY = 86400;

/** The Sun's sidereal rotation rate, rad/s (IAU W rate, 14.1844 degrees a day; data/rotation.json). */
export const SUN_OMEGA = (14.1844 * DEG) / DAY;
/** Solar wind speed drawn where no L1 measurement covers the time, km/s (the typical slow wind). */
export const DEFAULT_WIND_KMS = 400;

/** Parameters per CME particle: radial fraction of the front distance, angular fraction of the half-angle, azimuth, brightness. */
export const CME_STRIDE = 4;
/** Share of a CME's particles in its leading edge; the rest fill the flux-rope body behind it. */
export const FRONT_SHARE = 0.6;

/**
 * Seeded parameters for `n` particles of one CME cloud: the leading edge a thin, ragged cap (radial fraction 0.9..1,
 * brighter toward the nose), the body a looser fill from 0.35 to 0.9, fainter. Same seed, same cloud.
 */
export function cmeCloud(n: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const out = new Float32Array(CME_STRIDE * n);
  const front = Math.round(n * FRONT_SHARE);
  for (let i = 0; i < n; i++) {
    const a = rnd();
    const b = rnd();
    const c = rnd();
    const d = rnd();
    let u: number;
    let s: number;
    let bright: number;
    if (i < front) {
      // the angular position uniform over the cap's area; the edge ragged by a few percent
      s = Math.sqrt(a);
      u = 1 - 0.1 * b * b;
      bright = 0.6 + 0.4 * (1 - s * s);
    } else {
      s = Math.sqrt(a) * 0.95;
      u = 0.35 + 0.55 * b;
      bright = 0.12 + 0.18 * u;
    }
    out[CME_STRIDE * i] = u;
    out[CME_STRIDE * i + 1] = s;
    out[CME_STRIDE * i + 2] = 2 * Math.PI * c;
    out[CME_STRIDE * i + 3] = bright * (0.7 + 0.6 * d);
  }
  return out;
}

/**
 * Writes one CME's particles, km from the Sun's centre in scene axes, into pos[3 o..], and their brightness into
 * glow[o..]: `axis` the unit direction of the CME, `halfAngle` radians, `rKm` the front distance, `opacity` the
 * cloud's (from its mass and spread). Turbulence: each particle wanders by a seeded, slowly changing offset that
 * grows with the cloud (`phase` advances it); `turn` (radians) turns the cloud about its axis, so CMEs sharing one
 * set of parameters do not look alike. Returns the next free index.
 */
export function writeCme(
  params: Float32Array,
  n: number,
  axis: ArrayLike<number>,
  halfAngle: number,
  rKm: number,
  opacity: number,
  phase: number,
  turn: number,
  pos: Float32Array,
  glow: Float32Array,
  o: number,
): number {
  // a basis around the axis
  const ax = axis[0]!;
  const ay = axis[1]!;
  const az = axis[2]!;
  let px = Math.abs(ax) < 0.9 ? 1 : 0;
  let py = px ? 0 : 1;
  let pz = 0;
  const dot = px * ax + py * ay + pz * az;
  px -= dot * ax;
  py -= dot * ay;
  pz -= dot * az;
  const pl = Math.hypot(px, py, pz);
  px /= pl;
  py /= pl;
  pz /= pl;
  const qx = ay * pz - az * py;
  const qy = az * px - ax * pz;
  const qz = ax * py - ay * px;
  for (let i = 0; i < n; i++) {
    const k = CME_STRIDE * i;
    const wob = Math.sin(phase + 7.1 * params[k + 2]! + 13.7 * params[k + 1]!);
    const u = params[k]! * (1 + 0.03 * wob);
    const th = params[k + 1]! * halfAngle * (1 + 0.05 * Math.cos(phase * 0.7 + 11.3 * params[k]!));
    const phi = params[k + 2]! + turn;
    const r = u * rKm;
    const st = Math.sin(th) * r;
    const ct = Math.cos(th) * r;
    const cp = Math.cos(phi) * st;
    const sp = Math.sin(phi) * st;
    const j = 3 * (o + i);
    pos[j] = ax * ct + px * cp + qx * sp;
    pos[j + 1] = ay * ct + py * cp + qy * sp;
    pos[j + 2] = az * ct + pz * cp + qz * sp;
    glow[o + i] = params[k + 3]! * opacity;
  }
  return o + n;
}

/**
 * A flare's brightness (0..1) `dt` seconds after its begin time: a rise over 10 minutes, then an exponential decay
 * with a 25-minute e-folding time (the soft X-ray light curve of a typical impulsive flare), scaled by its GOES
 * class (X 1, M 0.7, C and below 0.45, unknown 0.6). Zero before it begins.
 */
export function flareGlow(goesClass: string | null, dt: number): number {
  if (dt < 0) return 0;
  const letter = goesClass?.[0]?.toUpperCase();
  const scale = letter === "X" ? 1 : letter === "M" ? 0.7 : letter ? 0.45 : 0.6;
  const RISE = 600;
  const DECAY = 1500;
  return scale * (dt < RISE ? dt / RISE : Math.exp(-(dt - RISE) / DECAY));
}

/** Parameters per wind parcel: source longitude (rad, body-fixed), source latitude (rad), emission phase (0..1). */
export const WIND_STRIDE = 3;

/**
 * Seeded wind parcels from `streams` sources fixed on the Sun (spread in longitude, within 30 degrees of its
 * equator), `n` parcels in all, at evenly staggered emission phases along each stream.
 */
export function windParcels(n: number, streams: number, seed: number): Float32Array {
  const rnd = mulberry32(seed);
  const src = new Float32Array(2 * streams);
  for (let s = 0; s < streams; s++) {
    src[2 * s] = ((s + 0.5 * rnd()) / streams) * 2 * Math.PI;
    src[2 * s + 1] = (rnd() * 2 - 1) * 30 * DEG;
  }
  const out = new Float32Array(WIND_STRIDE * n);
  for (let i = 0; i < n; i++) {
    const s = i % streams;
    out[WIND_STRIDE * i] = src[2 * s]! + (rnd() - 0.5) * 10 * DEG;
    out[WIND_STRIDE * i + 1] = src[2 * s + 1]! + (rnd() - 0.5) * 10 * DEG;
    out[WIND_STRIDE * i + 2] = rnd();
  }
  return out;
}

const R = new Float64Array(9);

/**
 * Writes the parcels' positions at TDB t, km from the Sun's centre in scene axes, into pos, and their brightness
 * (fading in near the Sun and out toward rMax) into glow. A parcel leaves its source at speed vKmS and moves
 * radially; its source turns with the Sun (IAU rotation model), so a parcel now at distance r left when the source
 * was Omega r / v behind in longitude: the stream is an Archimedean (Parker) spiral. Parcels start at r0Km and
 * wrap at rMaxKm.
 */
export function writeWind(
  params: Float32Array,
  n: number,
  t: number,
  vKmS: number,
  r0Km: number,
  rMaxKm: number,
  pos: Float32Array,
  glow: Float32Array,
): void {
  bodyToEcliptic(10, t, R);
  const span = rMaxKm - r0Km;
  // distance travelled since J2000 modulo the span, without losing precision over decades
  const travelled = ((vKmS * (t % (span / vKmS))) / span) % 1;
  for (let i = 0; i < n; i++) {
    const k = WIND_STRIDE * i;
    let f = (params[k + 2]! + travelled) % 1;
    if (f < 0) f += 1;
    const r = r0Km + f * span;
    // body-fixed direction of the parcel now: its source's, lagging by the Sun's turn since it left
    const lon = params[k]! - (SUN_OMEGA * (r - r0Km)) / vKmS;
    const lat = params[k + 1]!;
    const bx = Math.cos(lat) * Math.cos(lon);
    const by = Math.cos(lat) * Math.sin(lon);
    const bz = Math.sin(lat);
    const ex = R[0]! * bx + R[1]! * by + R[2]! * bz;
    const ey = R[3]! * bx + R[4]! * by + R[5]! * bz;
    const ez = R[6]! * bx + R[7]! * by + R[8]! * bz;
    // scene = ecliptic (x, z, -y)
    pos[3 * i] = ex * r;
    pos[3 * i + 1] = ez * r;
    pos[3 * i + 2] = -ey * r;
    glow[i] = Math.min(1, f * 20) * (1 - f) * (1 - f);
  }
}
