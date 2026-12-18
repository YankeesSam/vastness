// T-256 (VN-SCN-023): the deep-time sky. Each catalogue star moves on a straight line through space at a constant
// velocity (the model of the Hipparcos catalogue, ESA SP-1200 vol. 1 sec. 1.5.5; Butkevich and Lindegren 2014,
// A&A 570 A62): its place at epoch t is u + w t, with u the unit direction at the catalogue epoch and w the space
// velocity in units of the star's distance per Julian year. |u + w t| is its distance relative to the catalogue's,
// which also brightens or dims it by 5 log10 |u + w t| magnitudes. Light-time across the motion is neglected (it
// shifts Barnard's Star's timing by under 0.1 per cent). A star with no parallax gets no radial term and so moves
// on a great circle at its proper motion. Pure: no three.js or DOM.

import { eclipticFromEquatorial } from "../frames.ts";
import { STAR_STRIDE, unitFromRaDec, type StarSet } from "./stars.ts";

/** VN-SCN-023: the control reaches 100,000 years either side. */
export const DEEP_YEARS_MAX = 100_000;

const ARCSEC = Math.PI / 180 / 3600;
/** Julian year, s. */
const JULIAN_YEAR_S = 365.25 * 86_400;
/** km/s in AU per Julian year: 1 AU/yr = 4.740470446 km/s (IAU 2012 au, Julian year). */
const KMS_PER_AU_YR = 4.740470446;

const eqScratch = new Float64Array(3);

/**
 * Unit direction `u` (ecliptic J2000) and space velocity `w` (ecliptic J2000, catalogue distances per Julian year)
 * of a star from J2000 right ascension and declination (degrees), proper motions in right ascension (times cos dec)
 * and declination (arcsec/yr), parallax (arcsec; NaN or <= 0 when unknown) and radial velocity (km/s; NaN unknown).
 */
export function spaceMotion(
  raDeg: number,
  decDeg: number,
  pmRaCosDec: number,
  pmDec: number,
  parallax: number,
  rvKms: number,
  u: Float64Array,
  w: Float64Array,
): void {
  const a = (raDeg * Math.PI) / 180;
  const d = (decDeg * Math.PI) / 180;
  const sa = Math.sin(a);
  const ca = Math.cos(a);
  const sd = Math.sin(d);
  const cd = Math.cos(d);
  const ma = (Number.isFinite(pmRaCosDec) ? pmRaCosDec : 0) * ARCSEC;
  const md = (Number.isFinite(pmDec) ? pmDec : 0) * ARCSEC;
  // radial: v_r (AU/yr) over the distance (1 / parallax in radians, AU)
  const mr = parallax > 0 && Number.isFinite(rvKms) ? (rvKms / KMS_PER_AU_YR) * parallax * ARCSEC : 0;
  // p (east), q (north), r (out), equatorial
  eqScratch[0] = -sa * ma - sd * ca * md + cd * ca * mr;
  eqScratch[1] = ca * ma - sd * sa * md + cd * sa * mr;
  eqScratch[2] = cd * md + sd * mr;
  eclipticFromEquatorial(eqScratch, w);
  eclipticFromEquatorial(unitFromRaDec(raDeg, decDeg, eqScratch), u);
}

/**
 * VN-SCN-023: the direction of a star `years` after its catalogue epoch, into `out` (unit vector); returns its
 * distance as a fraction of the catalogue distance.
 */
export function propagate(u: ArrayLike<number>, w: ArrayLike<number>, years: number, out: Float64Array): number {
  const x = u[0]! + w[0]! * years;
  const y = u[1]! + w[1]! * years;
  const z = u[2]! + w[2]! * years;
  const f = Math.hypot(x, y, z);
  out[0] = x / f;
  out[1] = y / f;
  out[2] = z / f;
  return f;
}

/** Epoch for the star sky, Julian years since J2000: the simulation time plus the deep-time offset (clamped). */
export function yearsFromTdb(tdbSeconds: number, offsetYears: number): number {
  const off = Number.isFinite(offsetYears) ? Math.min(DEEP_YEARS_MAX, Math.max(-DEEP_YEARS_MAX, offsetYears)) : 0;
  return tdbSeconds / JULIAN_YEAR_S + off;
}

const one = new Float64Array(3);

/**
 * VN-SCN-023: every star of `set` at `years` since J2000: unit directions (3 per star) into `dir` and V magnitudes
 * into `mag`.
 */
export function starsAtEpoch(set: StarSet, years: number, dir: Float64Array, mag: Float32Array): void {
  const d = set.data;
  for (let k = 0; k < set.count; k++) {
    const o = STAR_STRIDE * k;
    const f = propagate(d.subarray(o, o + 3), d.subarray(o + 5, o + 8), years, one);
    dir[3 * k] = one[0]!;
    dir[3 * k + 1] = one[1]!;
    dir[3 * k + 2] = one[2]!;
    mag[k] = d[o + 3]! + (f === 1 ? 0 : 5 * Math.log10(f));
  }
}

/**
 * A figure vertex follows the nearest catalogue star within this, degrees (the figures are built within 0.05 deg of
 * a star, tools/sky/constellations.ts MAX_STAR_OFFSET_DEG).
 */
export const FIGURE_ANCHOR_DEG = 0.1;

/**
 * The nearest star of `set` within `maxDeg` of each vertex (unit vectors, 3 numbers each) of `verts`, or -1 if none:
 * the star a constellation figure's vertex is drawn at.
 */
export function anchorVertices(verts: Float64Array, set: StarSet, maxDeg: number): Int32Array {
  const n = verts.length / 3;
  const out = new Int32Array(n).fill(-1);
  const minCos = Math.cos((maxDeg * Math.PI) / 180);
  const d = set.data;
  for (let i = 0; i < n; i++) {
    let best = minCos;
    for (let k = 0; k < set.count; k++) {
      const o = STAR_STRIDE * k;
      const c = verts[3 * i]! * d[o]! + verts[3 * i + 1]! * d[o + 1]! + verts[3 * i + 2]! * d[o + 2]!;
      if (c >= best) {
        best = c;
        out[i] = k;
      }
    }
  }
  return out;
}

/**
 * VN-SCN-023: constellation figure vertices at `years` since J2000: each anchored vertex keeps its small offset from
 * its star and moves with it; an unanchored one stays put. Into `out` (same layout as `verts`).
 */
export function moveVertices(
  verts: Float64Array,
  anchors: Int32Array,
  set: StarSet,
  years: number,
  out: Float64Array,
): void {
  const d = set.data;
  for (let i = 0; i < anchors.length; i++) {
    const k = anchors[i]!;
    const x = verts[3 * i]!;
    const y = verts[3 * i + 1]!;
    const z = verts[3 * i + 2]!;
    if (k < 0) {
      out[3 * i] = x;
      out[3 * i + 1] = y;
      out[3 * i + 2] = z;
      continue;
    }
    const o = STAR_STRIDE * k;
    propagate(d.subarray(o, o + 3), d.subarray(o + 5, o + 8), years, one);
    const vx = x + one[0]! - d[o]!;
    const vy = y + one[1]! - d[o + 1]!;
    const vz = z + one[2]! - d[o + 2]!;
    const f = Math.hypot(vx, vy, vz);
    out[3 * i] = vx / f;
    out[3 * i + 1] = vy / f;
    out[3 * i + 2] = vz / f;
  }
}
