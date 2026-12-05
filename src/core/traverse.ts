import { parseUtc } from "./time/scales";

// VN-EXT-031: a rover's traverse (public/traverse/<site>.json, written by tools/traverse from the mission's MMGIS
// waypoints, or Spirit's and Opportunity's PDS Geosciences traverses): dated waypoints in drive order, each with planetocentric latitude, east longitude and the total distance
// driven. A waypoint's time is the landing instant plus its sol count in Mars solar days, so it is the time of day
// the rover landed on that sol (within half a sol of the drive's end). Between waypoints the rover is interpolated;
// before the first it stands at the first, after the last at the last. Pure; no allocation per call.

/** Landing sites with a published traverse (tools/traverse/parse.ts ROVERS). */
export const TRAVERSE_SITES: readonly number[] = [8000041, 8000042, 8000044, 8000046];

export interface TraverseFile {
  site: number;
  name: string;
  source: string;
  credit: string;
  retrieved: string;
  landingUtc: string;
  solSeconds: number;
  /** The landing sol's number: 0 for MSL and Mars 2020, 1 for MER. Absent means 0. */
  landingSol?: number;
  /** [sol, lat, lon, distance m] in drive order. */
  points: number[][];
}

export interface Traverse {
  site: number;
  name: string;
  source: string;
  credit: string;
  retrieved: string;
  /** Landing, TDB seconds since J2000. */
  landing: number;
  solSeconds: number;
  landingSol: number;
  /** Per waypoint: TDB time, sol, latitude and east longitude (degrees), total distance (m). */
  t: Float64Array;
  sol: Float64Array;
  lat: Float64Array;
  lon: Float64Array;
  dist: Float64Array;
}

/** Checks and reads a traverse file; throws on a malformed one. */
export function readTraverse(f: TraverseFile): Traverse {
  const n = f.points?.length ?? 0;
  if (n < 2) throw new Error(`traverse ${f.site}: fewer than 2 points`);
  if (!(f.solSeconds > 0)) throw new Error(`traverse ${f.site}: bad solSeconds`);
  const landingSol = f.landingSol ?? 0;
  if (!Number.isInteger(landingSol)) throw new Error(`traverse ${f.site}: bad landingSol`);
  const landing = parseUtc(f.landingUtc.replace(/Z$/, ""));
  const tr: Traverse = {
    site: f.site,
    name: f.name,
    source: f.source,
    credit: f.credit,
    retrieved: f.retrieved,
    landing,
    solSeconds: f.solSeconds,
    landingSol,
    t: new Float64Array(n),
    sol: new Float64Array(n),
    lat: new Float64Array(n),
    lon: new Float64Array(n),
    dist: new Float64Array(n),
  };
  f.points.forEach((p, i) => {
    const [sol, lat, lon, d] = p as [number, number, number, number];
    if (![sol, lat, lon, d].every(Number.isFinite) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
      throw new Error(`traverse ${f.site}: bad point ${i}`);
    if (i > 0 && (sol < tr.sol[i - 1]! || d < tr.dist[i - 1]!))
      throw new Error(`traverse ${f.site}: point ${i} goes back in sol or distance`);
    tr.sol[i] = sol;
    tr.lat[i] = lat;
    tr.lon[i] = lon;
    tr.dist[i] = d;
    tr.t[i] = landing + (sol - landingSol) * f.solSeconds;
  });
  return tr;
}

export interface RoverState {
  /** Waypoints reached: points 0..index are behind the rover. -1 before the landing. */
  index: number;
  lat: number;
  lon: number;
  distM: number;
  /** Sol at t, in the mission's own count (whole sols since landing plus the landing sol's number). */
  sol: number;
  /** After the last published waypoint. */
  beyond: boolean;
}

/** Binary search: the last waypoint at or before t, -1 when t is before the first. */
function lastAt(tr: Traverse, t: number): number {
  let lo = 0;
  let hi = tr.t.length - 1;
  if (t < tr.t[0]!) return -1;
  if (t >= tr.t[hi]!) return hi;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (tr.t[m]! <= t) lo = m;
    else hi = m;
  }
  return lo;
}

/** The rover at TDB time t into out; index -1 (and nothing else meaningful) before the landing. */
export function roverAt(tr: Traverse, t: number, out: RoverState): RoverState {
  // an exact sol boundary is that sol
  out.sol = Math.floor((t - tr.landing) / tr.solSeconds + 1e-9) + tr.landingSol;
  out.beyond = false;
  if (t < tr.landing) {
    out.index = -1;
    return out;
  }
  const i = lastAt(tr, t);
  const n = tr.t.length;
  if (i < 0) {
    out.index = 0;
    out.lat = tr.lat[0]!;
    out.lon = tr.lon[0]!;
    out.distM = tr.dist[0]!;
    return out;
  }
  if (i === n - 1) {
    out.index = i;
    out.lat = tr.lat[i]!;
    out.lon = tr.lon[i]!;
    out.distM = tr.dist[i]!;
    out.beyond = t > tr.t[i]!;
    return out;
  }
  const u = (t - tr.t[i]!) / (tr.t[i + 1]! - tr.t[i]!);
  out.index = i;
  out.lat = tr.lat[i]! + u * (tr.lat[i + 1]! - tr.lat[i]!);
  out.lon = tr.lon[i]! + u * (tr.lon[i + 1]! - tr.lon[i]!);
  out.distM = tr.dist[i]! + u * (tr.dist[i + 1]! - tr.dist[i]!);
  return out;
}

export function createRoverState(): RoverState {
  return { index: -1, lat: 0, lon: 0, distM: 0, sol: 0, beyond: false };
}

/** "12.35 km" or "420 m". */
export function distanceText(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

/** The panel's line on the distance driven at the time shown. */
export function drivenText(tr: Traverse, s: RoverState): string {
  if (s.index < 0) return "Not landed yet at this time.";
  const last = tr.sol[tr.sol.length - 1]!;
  if (s.beyond)
    return `${distanceText(s.distM)} by sol ${last}, the latest published waypoint (sol ${s.sol} at the time shown).`;
  return `${distanceText(s.distM)} by sol ${s.sol}.`;
}

/** Unit vector of planetocentric (lat, lon) degrees in the body-fixed frame, into out[o..o+2]. */
export function bodyFixedUnit(lat: number, lon: number, out: Float64Array, o = 0): void {
  const a = (lat * Math.PI) / 180;
  const b = (lon * Math.PI) / 180;
  out[o] = Math.cos(a) * Math.cos(b);
  out[o + 1] = Math.cos(a) * Math.sin(b);
  out[o + 2] = Math.sin(a);
}
