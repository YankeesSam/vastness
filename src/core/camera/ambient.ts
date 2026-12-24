// T-281 (VN-UI-011): where ambient mode's camera goes: what is happening at the time shown, in this order: the Sun,
// the CMEs in flight (newest first), a geomagnetic storm at Earth, the spacecraft in contact with the Deep Space
// Network at its snapshot, then the other operating spacecraft. Pure: no three.js or DOM.

import { AU_KM } from "../constants";
import { linksAt } from "../dsn/dsn";
import type { DsnFile } from "../dsn/types";
import { cmesInFlight, flaresLit, stormAt, type SpaceWeather } from "../spaceweather/model";

export interface AmbientStop {
  /** The same thing keeps its key as time runs. */
  key: string;
  /** Horizons ID the camera goes to. */
  target: number;
  /** How far from it, km; left out, as far as choosing it would. */
  distanceKm?: number;
  title: string;
  note: string | null;
}

export interface AmbientInput {
  /** TDB seconds since J2000. */
  t: number;
  /** Null until loaded. */
  sw: SpaceWeather | null;
  dsn: DsnFile | null;
  /** The operating spacecraft with a position at t, in the order to visit them. */
  craft: readonly { id: number; name: string }[];
}

const MAX_CMES = 3;
/** A CME's cloud is seen whole from this many times its front's distance, and never from closer than this. */
const CME_FRAME = 2.8;
const CME_MIN_KM = 2e7;

export function ambientStops({ t, sw, dsn, craft }: AmbientInput): AmbientStop[] {
  const flare = sw
    ? flaresLit(sw, t)
        .filter((f) => f.class !== null)
        .at(-1)
    : undefined;
  const out: AmbientStop[] = [
    { key: "sun", target: 10, title: "The Sun", note: flare ? `${flare.class} flare in the last two hours` : null },
  ];
  if (sw) {
    for (const f of cmesInFlight(sw, t).slice(-MAX_CMES).reverse()) {
      const c = sw.cmes[f.index]!;
      out.push({
        key: `cme:${c.id}`,
        target: 10,
        distanceKm: Math.max(CME_MIN_KM, CME_FRAME * f.rKm),
        title: "Solar storm on its way",
        note: `${Math.round(c.speed).toLocaleString("en-US")} km/s, ${(f.rKm / AU_KM).toFixed(2)} AU from the Sun`,
      });
    }
    const storm = stormAt(sw, t);
    if (storm)
      out.push({ key: "storm", target: 399, title: "Geomagnetic storm at Earth", note: `Kp ${Math.round(storm.kp)}` });
  }
  const names = new Map(craft.map((c) => [c.id, c.name]));
  const shown = new Set<number>();
  if (dsn && linksAt(dsn, t)) {
    const place = new Map(dsn.complexes.map((c) => [c.id, c.name]));
    for (const dish of dsn.dishes)
      for (const l of dish.links) {
        const title = names.get(l.craft);
        if (title === undefined || shown.has(l.craft) || !(l.up || l.down)) continue;
        shown.add(l.craft);
        out.push({
          key: `dsn:${l.craft}`,
          target: l.craft,
          title,
          note: `In contact with ${place.get(dish.complex) ?? dish.complex}'s ${dish.name} (Deep Space Network)`,
        });
      }
  }
  for (const c of craft)
    if (!shown.has(c.id)) out.push({ key: `craft:${c.id}`, target: c.id, title: c.name, note: null });
  return out;
}

/** The first stop not yet seen, now marked seen; when all are, the round starts again. */
export function nextStop(stops: readonly AmbientStop[], seen: Set<string>): AmbientStop {
  let s = stops.find((x) => !seen.has(x.key));
  if (!s) {
    seen.clear();
    s = stops[0]!;
  }
  seen.add(s.key);
  return s;
}
