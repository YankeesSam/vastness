// T-170 (VN-EXT-031): rover traverses from the LROC team's featured-site maps (lroc.asu.edu/featured_sites, the
// "Zoomable Traverse" pages): GeoJSON served at /geojson/<layer>.geojson, longitude and latitude in degrees on the
// Moon (IAU2000:30100, mean Earth/polar axis). The rover's path is traced on LRO NAC images as line pieces; Lunokhod 1
// has its numbered stops, Yutu-2 its positions found on dated NAC images. A track follows the traced path vertex by
// vertex: fixed points (a place at a time) are found on the path in drive order, and between two fixes the rover moves
// along the path at an even pace; a fix held over several days (a lunar night) is two points at one place. The distance
// is measured along the traced path on the 1737.4 km sphere. Pure.

import { arc } from "./apollo.ts";
import type { TraverseFile } from "./parse.ts";

export interface LatLon {
  lat: number;
  lon: number;
}

export interface LrocPoint extends LatLon {
  id?: number;
  /** YYYY-MM-DD of the NAC image the rover was found on. */
  date?: string;
  image?: string;
}

interface Collection {
  type?: unknown;
  features?: { properties?: Record<string, unknown>; geometry?: { type?: unknown; coordinates?: unknown } }[];
}

function features(json: unknown): NonNullable<Collection["features"]> {
  const c = json as Collection;
  if (c?.type !== "FeatureCollection" || !Array.isArray(c.features)) throw new Error("LROC: not a FeatureCollection");
  return c.features;
}

function lonLat(c: unknown): LatLon {
  if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number")
    throw new Error("LROC: bad coordinate");
  return { lat: c[1], lon: c[0] > 180 ? c[0] - 360 : c[0] };
}

/** The LineString pieces of a traverse layer, in file order. */
export function parseLrocLines(json: unknown): LatLon[][] {
  return features(json).map((f, k) => {
    if (f.geometry?.type !== "LineString" || !Array.isArray(f.geometry.coordinates))
      throw new Error(`LROC: feature ${k} is not a LineString`);
    return f.geometry.coordinates.map(lonLat);
  });
}

/** The points of a stops or rover-points layer, with their id or image date where given. */
export function parseLrocPoints(json: unknown): LrocPoint[] {
  return features(json).map((f, k) => {
    if (f.geometry?.type !== "Point") throw new Error(`LROC: feature ${k} is not a Point`);
    const p: LrocPoint = lonLat(f.geometry.coordinates);
    const q = f.properties ?? {};
    if (typeof q.id === "number") p.id = q.id;
    if (typeof q.date === "string") p.date = q.date;
    if (typeof q.image_name === "string") p.image = q.image_name;
    return p;
  });
}

/** One path from pieces taken in order, leaving out `skip`; throws where a piece starts farther than maxGapM away. */
export function chainPath(pieces: readonly LatLon[][], o: { skip: readonly number[]; maxGapM: number }): LatLon[] {
  const out: LatLon[] = [];
  pieces.forEach((piece, k) => {
    if (o.skip.includes(k) || piece.length === 0) return;
    const last = out.at(-1);
    if (last) {
      const gap = arc(last, piece[0]!);
      if (gap > o.maxGapM) throw new Error(`LROC: piece ${k} starts ${gap.toFixed(1)} m from the path's end`);
    }
    out.push(...piece);
  });
  return out;
}

/** For each place in drive order, the nearest path vertex at or after the previous one's; throws beyond tolM. */
export function snap(path: readonly LatLon[], places: readonly LatLon[], tolM: number): number[] {
  let from = 0;
  return places.map((p, k) => {
    let best = -1;
    let bestM = Infinity;
    for (let i = from; i < path.length; i++) {
      const m = arc(path[i]!, p);
      if (m < bestM) {
        bestM = m;
        best = i;
      }
    }
    if (bestM > tolM) throw new Error(`LROC: place ${k} is ${bestM.toFixed(1)} m from the path`);
    from = best;
    return best;
  });
}

export interface PathTrack {
  site: number;
  name: string;
  source: string;
  credit: string;
  retrieved: string;
  landingUtc: string;
  precision: string;
  path: readonly LatLon[];
  /** At UTC ms the rover is at path vertex i; in drive order. */
  fixes: readonly { ms: number; i: number }[];
}

const DAY_MS = 86_400_000;

/** The track file: the path's vertices timed between fixes by distance along the path, unit Earth days. */
export function pathTraverse(t: PathTrack): TraverseFile {
  const cum = [0];
  for (let i = 1; i < t.path.length; i++) cum.push(cum[i - 1]! + arc(t.path[i - 1]!, t.path[i]!));
  const landingMs = Date.parse(t.landingUtc);
  const points: number[][] = [];
  const push = (ms: number, i: number) => {
    const p = t.path[i]!;
    points.push([
      Number(((ms - landingMs) / DAY_MS).toFixed(6)),
      Number(p.lat.toFixed(6)),
      Number(p.lon.toFixed(6)),
      Number(cum[i]!.toFixed(1)),
    ]);
  };
  t.fixes.forEach((b, k) => {
    if (k === 0) return push(b.ms, b.i);
    const a = t.fixes[k - 1]!;
    if (b.i < a.i || b.ms < a.ms || (b.i > a.i && b.ms === a.ms))
      throw new Error(`${t.name}: fix ${k} goes back (or moves in no time)`);
    if (b.i === a.i) {
      if (b.ms > a.ms) push(b.ms, b.i);
      return;
    }
    const span = cum[b.i]! - cum[a.i]!;
    for (let i = a.i + 1; i <= b.i; i++) {
      const u = span > 0 ? (cum[i]! - cum[a.i]!) / span : (i - a.i) / (b.i - a.i);
      push(a.ms + u * (b.ms - a.ms), i);
    }
  });
  return {
    site: t.site,
    name: t.name,
    source: t.source,
    credit: t.credit,
    retrieved: t.retrieved,
    landingUtc: t.landingUtc,
    landingSol: 0,
    solSeconds: 86400,
    unit: "day",
    precision: t.precision,
    points,
  };
}

interface Common {
  site: number;
  name: string;
  credit: string;
  retrieved: string;
  landingUtc: string;
  landingSource: string;
  /** The rover leaves the lander, UTC. */
  egressUtc: string;
  egressSource: string;
  pathUrl: string;
  pointsUrl: string;
  pathSource: string;
  precision: string;
  /** Line pieces left out (side spurs), by index in the file. */
  skipPieces: number[];
  maxGapM: number;
  /** How far a stop or sighting may lie from the traced path, m. */
  snapM: number;
}

export interface LunarDayTable extends Common {
  daysSource: string;
  /**
   * Each lunar day's dates (YYYY-MM-DD, first and last day of driving), its odometer length (m) and the LROC stop
   * where its night was spent; a day without a stop shares the path to the next stop (or the end) with the days
   * before it by their odometer lengths.
   */
  days: { day: number; start: string; end: string; m: number; stop?: number; what: string }[];
}

const noon = (date: string): number => {
  const ms = Date.parse(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(ms)) throw new Error(`LROC: bad date ${date}`);
  return ms;
};

/** Lunokhod 1: each lunar day drives from the last night's stop to its own, from noon of its first to noon of its last day. */
export function lunarDayTraverse(t: LunarDayTable, lines: LatLon[][], stops: LrocPoint[]): TraverseFile {
  const path = chainPath(lines, { skip: t.skipPieces, maxGapM: t.maxGapM });
  const ordered = t.days.filter((d) => d.stop !== undefined).map((d) => stops.find((s) => s.id === d.stop));
  if (ordered.some((s) => !s)) throw new Error(`${t.name}: a day names a stop LROC does not have`);
  const at = snap(path, ordered as LrocPoint[], t.snapM);
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1]! + arc(path[i - 1]!, path[i]!));
  // the vertex each day ends at: its stop, or shared out by odometer up to the next stop or the end
  const ends: number[] = [];
  let k = 0;
  let from = 0;
  let group: number[] = [];
  t.days.forEach((d, j) => {
    group.push(j);
    const last = j === t.days.length - 1;
    if (d.stop === undefined && !last) return;
    const to = d.stop === undefined ? path.length - 1 : at[k++]!;
    const total = group.reduce((a, g) => a + t.days[g]!.m, 0);
    let run = 0;
    for (const g of group) {
      run += t.days[g]!.m;
      if (g === j) {
        ends.push(to);
        continue;
      }
      const want = cum[from]! + (run / total) * (cum[to]! - cum[from]!);
      let i = from;
      while (i < to && cum[i + 1]! <= want) i++;
      ends.push(i);
    }
    from = to;
    group = [];
  });
  const fixes = [
    { ms: Date.parse(t.landingUtc), i: 0 },
    { ms: Date.parse(t.egressUtc), i: 0 },
  ];
  t.days.forEach((d, j) => {
    if (j > 0) fixes.push({ ms: noon(d.start), i: ends[j - 1]! });
    fixes.push({ ms: noon(d.end), i: ends[j]! });
  });
  return pathTraverse({
    ...t,
    source: `${t.pathUrl}; ${t.pointsUrl}; ${t.pathSource}; ${t.daysSource}; ${t.landingSource}`,
    path,
    fixes,
  });
}

export type SightingTable = Common;

/** Yutu-2: on the lander until egress, then at each LROC sighting at noon of its image's day. */
export function sightingTraverse(t: SightingTable, lines: LatLon[][], seen: LrocPoint[]): TraverseFile {
  const path = chainPath(lines, { skip: t.skipPieces, maxGapM: t.maxGapM });
  const dated = [...seen].sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
  if (dated.some((s) => !s.date)) throw new Error(`${t.name}: a sighting has no date`);
  const at = snap(path, dated, t.snapM);
  const fixes = [
    { ms: Date.parse(t.landingUtc), i: 0 },
    { ms: Date.parse(t.egressUtc), i: 0 },
    ...dated.map((s, k) => ({ ms: noon(s.date!), i: at[k]! })),
  ];
  return pathTraverse({
    ...t,
    source: `${t.pathUrl}; ${t.pointsUrl}; ${t.pathSource}; ${t.landingSource}; ${t.egressSource}`,
    path,
    fixes,
  });
}
