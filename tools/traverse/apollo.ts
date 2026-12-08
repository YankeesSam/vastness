// T-173 (VN-EXT-031): an Apollo LRV traverse from a hand table of published facts (data/traverse/apollo<N>.json): the
// rover's parking places at each stop (latitude and east longitude), the crew's arrival and departure at each in
// ground elapsed time (GET, from range zero), and the measured length of each driven leg. The track counts hours after
// landing; a stop is two points at one place, so the rover stands still between arrival and departure. Between stops it
// is drawn on a straight line, while the distance follows the measured route; a leg through an intermediate stop
// (the SEP site beside the LM) puts the shorter hop on a straight line and the rest of the leg on the longer. Pure.

import type { TraverseFile } from "./parse.ts";

export interface ApolloTable {
  site: number;
  name: string;
  credit: string;
  retrieved: string;
  rangeZeroUtc: string;
  landingGet: string;
  eventsSource: string;
  placesSource: string;
  legsSource: string;
  places: Record<string, { lat: number; lon: number; what: string }>;
  /** A leg without km is measured on a straight line. */
  legs: { from: string; to: string; via?: string; km?: number }[];
  events: { get: string; at: string; what: string }[];
}

/** The Moon's mean radius, m (IAU). */
export const MOON_RADIUS_M = 1_737_400;

/** "hhh:mm:ss" ground elapsed time in seconds. */
export function getSeconds(get: string): number {
  const m = /^(\d+):([0-5]\d):([0-5]\d)$/.exec(get);
  if (!m) throw new Error(`not an elapsed time: ${get}`);
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Great-circle distance on the Moon, m. */
export function arc(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 2 * MOON_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The track file of an Apollo LRV table; throws on a place or leg the table does not have. */
export function apolloTraverse(t: ApolloTable): TraverseFile {
  const place = (id: string) => {
    const p = t.places[id];
    if (!p) throw new Error(`${t.name}: no place ${id}`);
    return p;
  };
  const landing = getSeconds(t.landingGet);
  const landingUtc = new Date(Date.parse(t.rangeZeroUtc) + landing * 1000).toISOString().replace(/\.000Z$/, "Z");
  const leg = (from: string, to: string, via?: string) => {
    const l = t.legs.find((x) => x.from === from && x.to === to && x.via === via);
    if (!l) throw new Error(`${t.name}: no leg from ${from} to ${to}${via ? ` by way of ${via}` : ""}`);
    return l.km === undefined ? arc(place(from), place(to)) : l.km * 1000;
  };
  const points: number[][] = [];
  let dist = 0;
  let legStart = 0; // the distance where a leg through an intermediate stop began
  let legFrom = "";
  let here = "";
  t.events.forEach((e, i) => {
    const p = place(e.at);
    if (i > 0 && e.at !== here) {
      const via = t.legs.some((l) => l.from === here && l.via === e.at);
      if (via) {
        // look ahead to where the leg goes after this stop
        const next = t.events.slice(i + 1).find((x) => x.at !== e.at);
        if (!next) throw new Error(`${t.name}: the leg through ${e.at} has no end`);
        const km = leg(here, next.at, e.at);
        const a = arc(place(here), p);
        const b = arc(p, place(next.at));
        legStart = dist;
        legFrom = here;
        dist += a <= b ? a : km - b;
      } else if (legFrom && t.legs.some((l) => l.from === legFrom && l.to === e.at && l.via === here)) {
        dist = legStart + leg(legFrom, e.at, here);
        legFrom = "";
      } else {
        dist += leg(here, e.at);
        legFrom = "";
      }
    }
    here = e.at;
    points.push([
      Number(((getSeconds(e.get) - landing) / 3600).toFixed(6)),
      Number(p.lat.toFixed(6)),
      Number(p.lon.toFixed(6)),
      Number(dist.toFixed(1)),
    ]);
  });
  return {
    site: t.site,
    name: t.name,
    source: `${t.placesSource}; ${t.legsSource}; ${t.eventsSource}`,
    credit: t.credit,
    retrieved: t.retrieved,
    landingUtc,
    landingSol: 0,
    solSeconds: 3600,
    unit: "hour",
    points,
  };
}

// T-174 (VN-EXT-031): an Apollo LRV traverse from the navigation system's readouts (Smith and Mastin 1973, NASA
// TN D-7469): at each readout the crew read the bearing and range to the place the system was initialized (the LM, or
// the ALSEP or SEP site), in day, hour, minute and second of ground elapsed time. The rover stands at the origin minus
// the range along the bearing, on the plane tangent at the origin (a few kilometres on the Moon: well under a metre
// from the sphere, against the system's 600 m specification at 5 km). A row may name a place (`at`), which wins over
// its readout: the LM where the table says the crew arrived there without a readout, or the LRV's final place seen
// from orbit. Rows with neither are dropped. Distance runs along the straight lines between readouts and is scaled per
// traverse to the odometer total the report gives, so each traverse ends at its measured length. Pure.

export interface NavRow {
  /** "dd hh mm ss" ground elapsed time, as TN D-7469 prints it. */
  get: string;
  /** Navigation bearing to the origin, degrees from lunar north. */
  bearing?: number;
  /** Navigation range to the origin, km. */
  rangeKm?: number;
  /** A place in the table's places, which wins over the readout. */
  at?: string;
  what?: string;
}

export interface NavTable {
  site: number;
  name: string;
  credit: string;
  retrieved: string;
  rangeZeroUtc: string;
  landingGet: string;
  eventsSource: string;
  readoutsSource: string;
  placesSource: string;
  places: Record<string, { lat: number; lon: number; what: string }>;
  traverses: { table: string; origin: string; odometerKm: number; rows: NavRow[] }[];
}

/** "dd hh mm ss" ground elapsed time in seconds. */
export function dayGetSeconds(get: string): number {
  const m = /^(\d\d) ([0-2]\d) ([0-5]\d) ([0-5]\d)$/.exec(get);
  if (!m) throw new Error(`not an elapsed time: ${get}`);
  return Number(m[1]) * 86400 + Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4]);
}

/** The rover's place from a readout: range m along the bearing (deg) to the origin, read backwards. */
export function navPosition(
  origin: { lat: number; lon: number },
  bearing: number,
  rangeM: number,
): { lat: number; lon: number } {
  const r = Math.PI / 180;
  const east = -rangeM * Math.sin(bearing * r);
  const north = -rangeM * Math.cos(bearing * r);
  return {
    lat: origin.lat + north / MOON_RADIUS_M / r,
    lon: origin.lon + east / (MOON_RADIUS_M * Math.cos(origin.lat * r)) / r,
  };
}

/** The track file of a TN D-7469 readout table; throws on a place it does not have or a traverse that never moves. */
export function navTraverse(t: NavTable): TraverseFile {
  const place = (id: string) => {
    const p = t.places[id];
    if (!p) throw new Error(`${t.name}: no place ${id}`);
    return p;
  };
  const landing = getSeconds(t.landingGet);
  const landingUtc = new Date(Date.parse(t.rangeZeroUtc) + landing * 1000).toISOString().replace(/\.000Z$/, "Z");
  const points: number[][] = [];
  let total = 0;
  for (const tr of t.traverses) {
    const origin = place(tr.origin);
    const fixes: { s: number; lat: number; lon: number }[] = [];
    for (const row of tr.rows) {
      const s = dayGetSeconds(row.get);
      if (row.at !== undefined) fixes.push({ s, ...place(row.at) });
      else if (row.bearing !== undefined && row.rangeKm !== undefined)
        fixes.push({ s, ...navPosition(origin, row.bearing, row.rangeKm * 1000) });
    }
    const legs = fixes.map((f, i) => (i === 0 ? 0 : arc(fixes[i - 1]!, f)));
    const path = legs.reduce((a, b) => a + b, 0);
    if (!(path > 0)) throw new Error(`${t.name}: ${tr.table} does not move`);
    let along = 0;
    fixes.forEach((f, i) => {
      along += legs[i]!;
      points.push([
        Number(((f.s - landing) / 3600).toFixed(6)),
        Number(f.lat.toFixed(6)),
        Number(f.lon.toFixed(6)),
        Number((total + (along / path) * tr.odometerKm * 1000).toFixed(1)),
      ]);
    });
    total += tr.odometerKm * 1000;
  }
  return {
    site: t.site,
    name: t.name,
    source: `${t.readoutsSource}; ${t.placesSource}; ${t.eventsSource}`,
    credit: t.credit,
    retrieved: t.retrieved,
    landingUtc,
    landingSol: 0,
    solSeconds: 3600,
    unit: "hour",
    precision:
      "positions are the navigation system's bearing and range readouts (good to a few hundred metres), distances its odometer totals, and between readouts the rover is drawn on a straight line.",
    points,
  };
}
