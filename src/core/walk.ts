import { AU_KM, BODIES, type BodyId } from "./constants";
import type { StateFn } from "./sky/ground";

// T-253 (VN-UI-009): the solar-system walk. The user picks a scale (Neptune's distance from the Sun on the day shown
// as a walk of N km) and walks it; the GPS fixes add up the distance walked, and each planet is announced as the walk
// passes its distance from the Sun that day on the same scale. Pure: the fixes come in from the app and stay there.

/** The planets on the walk, Mercury to Neptune. */
export const WALK_PLANETS: readonly BodyId[] = [199, 299, 399, 499, 599, 699, 799, 899];

/** Neptune's distance as a walk, km; the first is the default (W-089: Neptune 5 km away). */
export const WALK_SCALES_KM = [5, 1, 2, 3, 10, 20] as const;

/** IUGG mean Earth radius R1, km (Moritz 2000, Geodetic Reference System 1980). */
export const MEAN_EARTH_RADIUS_KM = 6371.0088;

/** Fixes less certain than this (metres, 1 sigma as the browser reports it) are not used. */
export const MAX_ACCURACY_M = 50;

/** Steps faster than this (m/s) are GPS jumps, or not walking; they are not counted. */
export const MAX_SPEED_M_S = 12;

export interface Stop {
  id: number;
  name: string;
  /** Distance from the Sun on the day, km. */
  sunKm: number;
  /** Where it falls along the walk, metres from the start (the Sun). */
  walkM: number;
}

/**
 * The planets' places along a walk on which Neptune's distance from the Sun at t is `neptuneKm` km, nearest first;
 * null when Neptune's position is not known at t. A planet whose position is not known is left out.
 */
export function walkStops(state: StateFn, t: number, neptuneKm: number): Stop[] | null {
  const out = new Float64Array(6);
  const sun = (id: number): number | null => (state(id, t, out) ? Math.hypot(out[0]!, out[1]!, out[2]!) : null);
  const neptune = sun(899);
  if (neptune === null || neptune <= 0) return null;
  const scale = (neptuneKm * 1000) / neptune;
  const stops: Stop[] = [];
  for (const id of WALK_PLANETS) {
    const d = sun(id);
    if (d !== null) stops.push({ id, name: BODIES[id].name, sunKm: d, walkM: d * scale });
  }
  return stops.sort((a, b) => a.walkM - b.walkM);
}

export interface LatLon {
  /** Degrees. */
  lat: number;
  lon: number;
}

/** A GPS fix as the browser gives it. */
export interface Fix extends LatLon {
  /** Metres. */
  accuracy: number;
  /** Milliseconds (any epoch). */
  time: number;
}

/** Great-circle distance on the mean Earth, km (haversine). */
export function groundKm(a: LatLon, b: LatLon): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * MEAN_EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface Walked {
  /** Distance walked so far, km. */
  km: number;
  /** The fix the next step is measured from. */
  anchor: Fix | null;
}

export function startWalk(): Walked {
  return { km: 0, anchor: null };
}

/**
 * Adds a fix. A step counts once it is longer than both fixes' uncertainty (so standing still with GPS jitter adds
 * nothing, and a walk is measured in chords a few metres long); fixes less certain than MAX_ACCURACY_M, and steps
 * faster than MAX_SPEED_M_S, are dropped.
 */
export function addFix(w: Walked, f: Fix): Walked {
  if (!(f.accuracy <= MAX_ACCURACY_M)) return w;
  const a = w.anchor;
  if (!a) return { km: w.km, anchor: f };
  const m = groundKm(a, f) * 1000;
  if (m <= Math.max(a.accuracy, f.accuracy)) return w;
  const s = (f.time - a.time) / 1000;
  if (s <= 0 || m / s > MAX_SPEED_M_S) return w;
  return { km: w.km + m / 1000, anchor: f };
}

/** The stops the walk has reached. */
export function passedStops(stops: readonly Stop[], walkedKm: number): Stop[] {
  return stops.filter((s) => s.walkM <= walkedKm * 1000);
}

/** A walk distance as said and shown: metres below a kilometre, else km to three figures. */
export function walkLength(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toPrecision(3)} km`;
}

/** What is said when the walk reaches a stop. */
export function announcement(s: Stop): string {
  return `You have reached ${s.name}: ${(s.sunKm / AU_KM).toPrecision(3)} AU from the Sun that day, ${walkLength(s.walkM)} along this walk.`;
}
