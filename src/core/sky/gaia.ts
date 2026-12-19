// VN-EXT-020: the stellar neighbourhood from Gaia DR3. public/stars/gaia.bin holds the stars within 50 pc with good
// parallaxes (tools/gaia/build.ts) as positions in the ecliptic J2000 frame (ADR-0003) in parsecs from the Sun, with
// absolute G magnitudes and effective temperatures. Unlike the bright-star sky (stars.ts, at infinity) these stars
// sit at their distances; the scene shows them once the camera has left the solar system. Pure: no three.js or DOM.

import { AU_KM } from "../constants.ts";
import { starAlpha } from "./stars.ts";

/** "VGAI" little-endian. */
export const GAIA_MAGIC = 0x49414756;
export const GAIA_VERSION = 2;
export const GAIA_HEADER_BYTES = 12;
/**
 * Floats per star: x, y, z (ecliptic J2000, pc from the Sun, at the Gaia epoch), absolute G magnitude, effective
 * temperature K (NaN unknown), then vx, vy, vz (ecliptic J2000, pc per Julian year; v2, T-295).
 */
export const GAIA_STRIDE = 8;

/** The Gaia DR3 reference epoch, J2016.0, in Julian years since J2000. */
export const GAIA_EPOCH_YEARS = 16;

/** One parsec, km: 648000/pi AU (IAU 2015 Resolution B2). */
export const PC_KM = (648_000 / Math.PI) * AU_KM;

/** Camera distance from the Sun where the neighbourhood starts to show, km (about 134 AU, past the heliopause). */
export const NEIGHBOURHOOD_START_KM = 2e10;
/** ... and where it is fully shown, km (about 1340 AU). */
export const NEIGHBOURHOOD_FULL_KM = 2e11;

export interface GaiaSet {
  count: number;
  /** GAIA_STRIDE floats per star, brightest (seen from the Sun) first. */
  data: Float32Array;
}

export function encodeGaia(stars: Float32Array): ArrayBuffer {
  const count = stars.length / GAIA_STRIDE;
  if (!Number.isInteger(count)) throw new Error("gaia: data length is not a multiple of the stride");
  const buf = new ArrayBuffer(GAIA_HEADER_BYTES + stars.byteLength);
  const dv = new DataView(buf);
  dv.setUint32(0, GAIA_MAGIC, true);
  dv.setUint32(4, GAIA_VERSION, true);
  dv.setUint32(8, count, true);
  for (let i = 0; i < stars.length; i++) dv.setFloat32(GAIA_HEADER_BYTES + 4 * i, stars[i]!, true);
  return buf;
}

export function decodeGaia(buf: ArrayBuffer): GaiaSet {
  if (buf.byteLength < GAIA_HEADER_BYTES) throw new Error("gaia: file too short");
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== GAIA_MAGIC) throw new Error("gaia: not a Gaia file");
  const version = dv.getUint32(4, true);
  if (version !== GAIA_VERSION) throw new Error(`gaia: version ${version}, expected ${GAIA_VERSION}`);
  const count = dv.getUint32(8, true);
  if (buf.byteLength !== GAIA_HEADER_BYTES + 4 * GAIA_STRIDE * count) throw new Error("gaia: size does not match");
  const data = new Float32Array(GAIA_STRIDE * count);
  for (let i = 0; i < data.length; i++) data[i] = dv.getFloat32(GAIA_HEADER_BYTES + 4 * i, true);
  return { count, data };
}

/**
 * VN-SCN-023: star `k` of `set` `years` (Julian years since J2000) on, into `out` (ecliptic J2000, pc from the Sun):
 * a straight line at its space velocity from its place at the Gaia epoch (the model of propermotion.ts).
 */
export function gaiaPositionAt(set: GaiaSet, k: number, years: number, out: Float64Array): void {
  const o = GAIA_STRIDE * k;
  const d = set.data;
  const dt = years - GAIA_EPOCH_YEARS;
  out[0] = d[o]! + d[o + 5]! * dt;
  out[1] = d[o + 1]! + d[o + 6]! * dt;
  out[2] = d[o + 2]! + d[o + 7]! * dt;
}

/** Apparent magnitude of a star of absolute magnitude `abs` seen from `distPc` parsecs (distance modulus). */
export function apparentMag(abs: number, distPc: number): number {
  return abs + 5 * Math.log10(distPc) - 5;
}

/**
 * VN-EXT-020: how much of the neighbourhood shows (0..1) for a camera `km` from the Sun: 0 inside the solar system,
 * rising with the logarithm of the distance to 1 at NEIGHBOURHOOD_FULL_KM. The bright-star sky fades by the same
 * amount, so the stars hand over from directions at infinity to positions at their distances.
 */
export function neighbourhoodFade(km: number): number {
  if (!(km > NEIGHBOURHOOD_START_KM)) return 0;
  if (km >= NEIGHBOURHOOD_FULL_KM) return 1;
  return Math.log(km / NEIGHBOURHOOD_START_KM) / Math.log(NEIGHBOURHOOD_FULL_KM / NEIGHBOURHOOD_START_KM);
}

/**
 * The faintest a neighbourhood star is drawn (opacity). Seen from tens of parsecs most of the set is fainter than the
 * eye's limit; the neighbourhood is a map of where the stars are, so each keeps at least this opacity, and brighter
 * ones follow the sky's ramp (starAlpha, stars.ts). The scene's shader mirrors this.
 */
export const GAIA_MIN_ALPHA = 0.15;

/** VN-EXT-020: opacity of a neighbourhood star of apparent magnitude `mag`, times `dim`. */
export function gaiaAlpha(mag: number, dim = 1): number {
  return Math.max(GAIA_MIN_ALPHA, starAlpha(mag)) * Math.min(1, Math.max(0, dim));
}
