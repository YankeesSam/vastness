// T-178 (VN-EXT-031): a Lunokhod traverse from a hand table of dated places (data/traverse/lunokhod2.json): the
// points of interest and overnight positions the paper measured on LRO images, each with the calendar day (or days) it
// gives, and the length driven in each lunar day. The track counts Earth days after landing (T-177): a place is put
// at its date, and places sharing a date are spaced evenly through that day (one alone at noon UTC); a place held over
// several days (a lunar night) is two events at one place. Between places the rover is drawn on a straight line,
// while the distance runs along those lines scaled per lunar day to the measured length, so each lunar day ends at
// its measured total. Pure.

import { arc } from "./apollo.ts";
import type { TraverseFile } from "./parse.ts";

export interface DatedTable {
  site: number;
  name: string;
  credit: string;
  retrieved: string;
  landingUtc: string;
  landingSource: string;
  placesSource: string;
  daysSource: string;
  eventsSource: string;
  places: Record<string, { lat: number; lon: number; what: string }>;
  /** Length driven in each lunar day, m. */
  days: { day: number; dates: string; m: number }[];
  /** In drive order; `day` is the lunar day whose driving brought the rover here. */
  events: { date: string; at: string; day: number; what: string }[];
}

const DAY_MS = 86_400_000;

/** The track file of a dated-places table; throws on a place or day it does not have, or dates going back. */
export function datedTraverse(t: DatedTable): TraverseFile {
  const place = (id: string) => {
    const p = t.places[id];
    if (!p) throw new Error(`${t.name}: no place ${id}`);
    return p;
  };
  const landingMs = Date.parse(t.landingUtc);
  const dayMs = t.events.map((e) => {
    const ms = Date.parse(`${e.date}T00:00:00Z`);
    if (!/^\d{4}-\d\d-\d\d$/.test(e.date) || !Number.isFinite(ms)) throw new Error(`${t.name}: bad date ${e.date}`);
    return ms;
  });
  dayMs.forEach((ms, i) => {
    if (i > 0 && ms < dayMs[i - 1]!) throw new Error(`${t.name}: event ${i} goes back in date`);
  });
  // legs and their lunar day; each day's sum scales to its measured length
  const legs = t.events.map((e, i) => (i === 0 ? 0 : arc(place(t.events[i - 1]!.at), place(e.at))));
  const scale = new Map<number, number>();
  for (const d of new Set(t.events.slice(1).map((e) => e.day))) {
    const len = t.days.find((x) => x.day === d);
    if (!len) throw new Error(`${t.name}: no length for lunar day ${d}`);
    const path = t.events.reduce((a, e, i) => (i > 0 && e.day === d ? a + legs[i]! : a), 0);
    if (!(path > 0)) throw new Error(`${t.name}: lunar day ${d} does not move`);
    scale.set(d, len.m / path);
  }
  const points: number[][] = [];
  let dist = 0;
  t.events.forEach((e, i) => {
    const p = place(e.at);
    if (i > 0) dist += legs[i]! * scale.get(e.day)!;
    const same = dayMs.filter((ms) => ms === dayMs[i]).length;
    const k = dayMs.slice(0, i).filter((ms) => ms === dayMs[i]).length;
    const ms = dayMs[i]! + ((k + 1) / (same + 1)) * DAY_MS;
    points.push([
      Number(((ms - landingMs) / DAY_MS).toFixed(6)),
      Number(p.lat.toFixed(6)),
      Number(p.lon.toFixed(6)),
      Number(dist.toFixed(1)),
    ]);
  });
  return {
    site: t.site,
    name: t.name,
    source: `${t.placesSource}; ${t.daysSource}; ${t.eventsSource}; ${t.landingSource}`,
    credit: t.credit,
    retrieved: t.retrieved,
    landingUtc: t.landingUtc,
    landingSol: 0,
    solSeconds: 86400,
    unit: "day",
    points,
  };
}
