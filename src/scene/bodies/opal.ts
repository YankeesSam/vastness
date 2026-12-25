import opal from "../../../data/opal.json";
import { tdbFromIso } from "../../core/spaceweather/cme";

// T-266 (VN-EXT-037): Hubble OPAL's global map of Jupiter, Saturn, Uranus or Neptune for the year shown, the nearest
// observed year's otherwise (data/opal.json, public/textures/opal), drawn in place of the planet's base map. What
// OPAL did not image (the poles, the hemisphere turned away) the build fills from that base map (tools/textures/opal.ts).

export interface OpalMap {
  id: number;
  year: number;
  /** First day of the observation. */
  date: string;
  file: string;
  /** TDB seconds at the start of the map's year and of the next. */
  from: number;
  to: number;
}

const yearStart = (y: number): number => tdbFromIso(`${y}-01-01T00:00Z`);

export function opalMaps(entries: readonly { id: number; year: number; date: string; file: string }[]): OpalMap[] {
  return entries.map((e) => ({
    id: e.id,
    year: e.year,
    date: e.date,
    file: `textures/${e.file}`,
    from: yearStart(e.year),
    to: yearStart(e.year + 1),
  }));
}

export const OPAL_MAPS: readonly OpalMap[] = opalMaps(opal.maps);

/** Planets with OPAL maps, ascending. */
export const OPAL_PLANETS: readonly number[] = [...new Set(OPAL_MAPS.map((m) => m.id))].sort((a, b) => a - b);

/** Map index (OPAL_MAPS) to its file, for BodyTextures. */
export const OPAL_FILES: ReadonlyMap<number, string> = new Map(OPAL_MAPS.map((m, i) => [i, m.file]));

/**
 * The index in `maps` of planet `id`'s map for TDB time t: the map of t's year, else the one whose year is nearest
 * (the later on a tie); -1 when the planet has none.
 */
export function opalMapAt(id: number, t: number, maps: readonly OpalMap[] = OPAL_MAPS): number {
  let best = -1;
  let bestGap = Infinity;
  for (let i = 0; i < maps.length; i++) {
    const m = maps[i]!;
    if (m.id !== id) continue;
    const gap = t < m.from ? m.from - t : t >= m.to ? t - m.to : 0;
    if (gap <= bestGap) {
      best = i;
      bestGap = gap;
    }
  }
  return best;
}

export const OPAL_CREDIT: string = opal.credit;
