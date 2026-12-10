// T-125, T-205, T-206 (VN-EXT-022): space weather that reads as weather. Pure maths for
// src/scene/spaceweather/Storms.tsx: a CME's bubble (its shading, bright turbulent front and fainter body, is the
// shader's), a flare's brief brightening and how its billboard stands on the Sun, and the ambient solar wind as
// parcels streaming radially out from sources fixed on the turning Sun, so that together they trace the Parker
// spiral, each drawn as a short streak. Allocates nothing per call.

import { mulberry32 } from "../heliosphere";
import { bodyToEcliptic } from "../rotation";

const DEG = Math.PI / 180;
const DAY = 86400;

/** The Sun's sidereal rotation rate, rad/s (IAU W rate, 14.1844 degrees a day; data/rotation.json). */
export const SUN_OMEGA = (14.1844 * DEG) / DAY;
/** Solar wind speed drawn where no L1 measurement covers the time, km/s (the typical slow wind). */
export const DEFAULT_WIND_KMS = 400;

/**
 * T-205 (VN-EXT-022): a CME drawn as a bubble (the "ice-cream cone" model of a CME's front): the sphere whose far
 * point is at the front distance `rKm` and whose sides touch the cone of half-angle `halfAngle` (radians) from the
 * Sun's centre. Returns its centre's distance along the CME's direction and its radius, km.
 */
export function cmeBubble(rKm: number, halfAngle: number): { centreKm: number; radiusKm: number } {
  const s = Math.sin(Math.min(Math.PI / 2, Math.max(0, halfAngle)));
  const centreKm = rKm / (1 + s);
  return { centreKm, radiusKm: centreKm * s };
}

/**
 * T-206: the roll (radians, counter-clockwise about the line of sight) that turns a camera-facing quad's +y onto the
 * on-screen direction of `radial`, given the camera's right and up axes (unit vectors). Zero when `radial` points
 * along the line of sight.
 */
export function billboardRoll(radial: ArrayLike<number>, right: ArrayLike<number>, up: ArrayLike<number>): number {
  const x = radial[0]! * right[0]! + radial[1]! * right[1]! + radial[2]! * right[2]!;
  const y = radial[0]! * up[0]! + radial[1]! * up[1]! + radial[2]! * up[2]!;
  if (Math.hypot(x, y) < 1e-9) return 0;
  return Math.atan2(-x, y);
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

/** Parcel i at distance r (km) on its stream, into pos[3 j..]; R holds the Sun's body-to-ecliptic matrix at t. */
function parcelAt(
  params: Float32Array,
  i: number,
  r: number,
  r0Km: number,
  vKmS: number,
  pos: Float32Array,
  j: number,
) {
  const k = WIND_STRIDE * i;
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
  pos[3 * j] = ex * r;
  pos[3 * j + 1] = ez * r;
  pos[3 * j + 2] = -ey * r;
}

/** Where along the span (0..1) parcel i is at TDB t. */
function parcelFraction(params: Float32Array, i: number, travelled: number): number {
  let f = (params[WIND_STRIDE * i + 2]! + travelled) % 1;
  if (f < 0) f += 1;
  return f;
}

/** Fraction of the span travelled since J2000, modulo 1, without losing precision over decades. */
const travelledAt = (t: number, vKmS: number, span: number): number => ((vKmS * (t % (span / vKmS))) / span) % 1;

const parcelGlow = (f: number): number => Math.min(1, f * 20) * (1 - f) * (1 - f);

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
  const travelled = travelledAt(t, vKmS, span);
  for (let i = 0; i < n; i++) {
    const f = parcelFraction(params, i, travelled);
    parcelAt(params, i, r0Km + f * span, r0Km, vKmS, pos, i);
    glow[i] = parcelGlow(f);
  }
}

/**
 * T-206: the parcels as streaks, two vertices each into pos (6 floats a parcel) and glow (2 a parcel): the head where
 * writeWind puts the parcel, with its brightness, and the tail `lengthKm` sunward on the same stream (not below r0Km),
 * dark, so a line between them fades out behind the parcel.
 */
export function writeWindStreaks(
  params: Float32Array,
  n: number,
  t: number,
  vKmS: number,
  r0Km: number,
  rMaxKm: number,
  lengthKm: number,
  pos: Float32Array,
  glow: Float32Array,
): void {
  bodyToEcliptic(10, t, R);
  const span = rMaxKm - r0Km;
  const travelled = travelledAt(t, vKmS, span);
  for (let i = 0; i < n; i++) {
    const f = parcelFraction(params, i, travelled);
    const r = r0Km + f * span;
    parcelAt(params, i, r, r0Km, vKmS, pos, 2 * i);
    parcelAt(params, i, Math.max(r0Km, r - lengthKm), r0Km, vKmS, pos, 2 * i + 1);
    glow[2 * i] = parcelGlow(f);
    glow[2 * i + 1] = 0;
  }
}
