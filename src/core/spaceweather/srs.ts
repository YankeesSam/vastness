// T-162 (VN-EXT-033): the Sun drawn from NOAA SWPC's solar region summaries where no HMI image is near the date
// shown: each day's sunspot regions laid out on a limb-darkened disc, in the same image coordinates as the Sun
// images (src/core/spaceweather/sunimage.ts: x solar west, y solar north as seen, z toward Earth), so the scene
// places and turns it with the same image matrix. Pure maths; the texture and the panel are in src/scene/sun and
// src/app/info.

import { bodyToEcliptic } from "../rotation";
import { tdbFromIso } from "./cme";
import { earthDirection, nearestIndex } from "./sunimage";
import type { SrsDay, SrsRegion } from "./types";

const DEG = Math.PI / 180;
const DAY = 86400;

/** An HMI image within this many days of the time shown is used (a storm's eruption image is a day or two before its arrival); otherwise the region summary is drawn. */
export const HMI_NEAR_DAYS = 2;
/** A region summary is drawn up to this far (days) from its valid time (00:00 UTC of its day). */
export const SRS_NEAR_DAYS = 1;

const P = new Float64Array(9);
const E = new Float64Array(3);

/**
 * B0, the heliographic latitude of the centre of the disc seen from Earth at TDB t (radians): the angle between
 * the Sun's IAU pole and the plane of the sky.
 */
export function sunB0(t: number): number {
  bodyToEcliptic(10, t, P);
  earthDirection(t, E);
  return Math.asin(P[2]! * E[0]! + P[5]! * E[1]! + P[8]! * E[2]!);
}

/** A point at heliographic latitude `lat` and central meridian distance `cmd` (radians) in image coordinates. */
export function heliographicToImage(lat: number, cmd: number, b0: number, out: Float64Array, o = 0): Float64Array {
  const cl = Math.cos(lat);
  const sl = Math.sin(lat);
  out[o] = cl * Math.sin(cmd);
  out[o + 1] = sl * Math.cos(b0) - cl * Math.cos(cmd) * Math.sin(b0);
  out[o + 2] = sl * Math.sin(b0) + cl * Math.cos(cmd) * Math.cos(b0);
  return out;
}

/** The angular radius (rad) of a round spot covering `msh` millionths of the solar hemisphere. */
export const spotRadius = (msh: number): number => Math.acos(1 - msh * 1e-6);

/** Spots as [x, y, z, angular radius] per spot (image coordinates, unit sphere). */
export type Spot = [number, number, number, number];

/** A deterministic number in [0, 1) from a region number and a spot index. */
function hash01(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * The spots of one region: its number of spots along its longitudinal extent, the leader at the west end and the
 * follower at the east end with most of the area (as in a bipolar group), the rest small between them with a
 * seeded spread in latitude. The areas add up to the region's area. The SRS gives the group, not each spot, so the
 * split is illustrative; position, extent, area and count are the report's.
 */
export function regionSpots(r: SrsRegion, b0: number): Spot[] {
  const [num, lat, cmd, area, ll, nn] = r;
  const n = Math.max(1, Math.min(nn, 40));
  const shares =
    n === 1 ? [1] : n === 2 ? [0.6, 0.4] : [0.4, 0.25, ...Array.from({ length: n - 2 }, () => 0.35 / (n - 2))];
  const out: Spot[] = [];
  const p = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    // leader (i = 0) west, follower (i = 1) east, others spread between
    const f = n === 1 ? 0.5 : i === 0 ? 0 : i === 1 ? 1 : 0.15 + 0.7 * hash01(num, i);
    const dLon = ll / 2 - f * ll;
    const dLat = n === 1 || i < 2 ? 0 : (hash01(num, i + 101) - 0.5) * Math.max(2, ll / 3);
    heliographicToImage((lat + dLat) * DEG, (cmd + dLon) * DEG, b0, p);
    out.push([p[0]!, p[1]!, p[2]!, spotRadius(area * shares[i]!)]);
  }
  return out;
}

/** Disc brightness (0..1) at the centre and the linear limb-darkening coefficient (visible light). */
export const DISC = { centre: 0.94, limbDarkening: 0.5, penumbra: 0.62, umbra: 0.22, umbraFraction: 0.45 };

/**
 * The disc as an RGBA image `size` px square, filling the image (disk fraction 1), row 0 at the bottom (south):
 * limb-darkened grey like the HMI continuum images, the spots darker, umbra inside penumbra.
 */
export function rasterDisc(spots: Spot[], size: number, out: Uint8Array): Uint8Array {
  const L = new Float32Array(size * size);
  const pix = (k: number) => ((k + 0.5) / size) * 2 - 1;
  for (let j = 0; j < size; j++) {
    const y = pix(j);
    for (let i = 0; i < size; i++) {
      const x = pix(i);
      const r2 = x * x + y * y;
      L[j * size + i] = r2 >= 1 ? 0 : DISC.centre * (1 - DISC.limbDarkening * (1 - Math.sqrt(1 - r2)));
    }
  }
  for (const [sx, sy, sz, th] of spots) {
    if (sz <= -Math.sin(th)) continue;
    const cosTh = Math.cos(th);
    const cosU = Math.cos(th * DISC.umbraFraction);
    // pixels within the spot's bounding box on the image (its outline projects inside a circle of radius sin th)
    const ext = Math.sin(th) + 2 / size;
    const i0 = Math.max(0, Math.floor(((sx - ext + 1) / 2) * size));
    const i1 = Math.min(size - 1, Math.ceil(((sx + ext + 1) / 2) * size));
    const j0 = Math.max(0, Math.floor(((sy - ext + 1) / 2) * size));
    const j1 = Math.min(size - 1, Math.ceil(((sy + ext + 1) / 2) * size));
    for (let j = j0; j <= j1; j++) {
      const y = pix(j);
      for (let i = i0; i <= i1; i++) {
        const x = pix(i);
        const r2 = x * x + y * y;
        if (r2 >= 1) continue;
        const c = x * sx + y * sy + Math.sqrt(1 - r2) * sz;
        if (c < cosTh) continue;
        const k = j * size + i;
        L[k] = L[k]! * (c >= cosU ? DISC.umbra : DISC.penumbra);
      }
    }
  }
  for (let k = 0; k < size * size; k++) {
    const v = Math.round(255 * L[k]!);
    out[4 * k] = v;
    out[4 * k + 1] = v;
    out[4 * k + 2] = v;
    out[4 * k + 3] = 255;
  }
  return out;
}

/** A year's days with their TDB times (00:00 UTC), and the days that have a region report. */
export interface SrsIndex {
  days: SrsDay[];
  times: Float64Array;
  reports: number[];
  reportTimes: Float64Array;
}

export function indexDays(days: SrsDay[]): SrsIndex {
  const times = Float64Array.from(days, (d) => tdbFromIso(`${d.date}T00:00:00Z`));
  const reports = days.flatMap((d, i) => (d.regions ? [i] : []));
  return { days, times, reports, reportTimes: Float64Array.from(reports, (i) => times[i]!) };
}

/** The report to draw at TDB t: the one whose valid time is nearest, within SRS_NEAR_DAYS, or null. */
export function reportAt(ix: SrsIndex, t: number): { day: SrsDay; t: number } | null {
  const k = nearestIndex(ix.reportTimes, t);
  if (k < 0 || Math.abs(ix.reportTimes[k]! - t) > SRS_NEAR_DAYS * DAY) return null;
  return { day: ix.days[ix.reports[k]!]!, t: ix.reportTimes[k]! };
}

/** The day containing TDB t (UTC calendar day, to the second), or null. */
export function dayAt(ix: SrsIndex, t: number): SrsDay | null {
  const k = nearestIndex(ix.times, t);
  if (k < 0) return null;
  const i = ix.times[k]! <= t ? k : k - 1;
  if (i < 0 || t - ix.times[i]! >= DAY + 1) return null;
  return ix.days[i]!;
}

/** Whether an HMI image at TDB ti is near enough to the time shown t to draw instead of the region summary. */
export const hmiNear = (ti: number, t: number): boolean => Math.abs(ti - t) <= HMI_NEAR_DAYS * DAY;
