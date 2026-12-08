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
function arc(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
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
