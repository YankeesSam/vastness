import { BODIES } from "./constants.ts";
import type { Ephemeris } from "./ephem/ephemeris.ts";
import { parseUtc } from "./time/scales.ts";

// T-245 (VN-INF-021): the events finder's core. Solar and lunar eclipses, planetary oppositions and conjunctions,
// searched over a window around a time on the ephemeris (heliocentric, ecliptic J2000, geometric), and the catalog's
// dated flybys and arrivals. Geocentric throughout, as the almanacs list them.
//
// - Conjunctions and oppositions: equal geocentric ecliptic longitudes (or 180 degrees apart for an opposition),
//   found as sign changes of the wrapped difference on a daily grid and refined by bisection to a minute. The J2000
//   ecliptic, not that of date: precession moves both bodies alike, so the instant is the same.
// - Eclipses: at each new and full Moon, the instant of greatest eclipse is refined (golden section) as NASA defines
//   it: for a solar eclipse the shadow axis (Sun to Moon) passing closest to Earth's centre; for a lunar eclipse the
//   Moon's centre passing closest to the axis of Earth's shadow. The type follows from the umbral and penumbral cone
//   radii there, Earth's shadow enlarged by 2 percent for the atmosphere (Danjon's rule, as most almanacs).

export type SkyEventKind = "solar-eclipse" | "lunar-eclipse" | "opposition" | "conjunction" | "flyby" | "arrival";

export interface SkyEvent {
  /** TDB seconds since J2000. */
  t: number;
  kind: SkyEventKind;
  /** Short title: "Total solar eclipse", "Mars at opposition", "Venus and Jupiter in conjunction". */
  label: string;
  /** Horizons IDs involved (the spacecraft for a flyby). */
  bodies: number[];
  /** Eclipse type, or separation in degrees for a conjunction. */
  detail?: string;
}

/** A dated catalog event (VN-TIM-005) with its object. */
export interface CatalogEventIn {
  id: number;
  name: string;
  date: string;
  kind: string;
  label: string;
}

export const SUN = 10;
export const EARTH = 399;
export const MOON = 301;
/** Planets whose oppositions are listed (the outer planets) and which pair in conjunctions. */
export const OUTER = [499, 599, 699, 799, 899] as const;
export const PLANETS = [199, 299, 499, 599, 699, 799, 899] as const;
/** Planet pairs in conjunction are listed when this close (degrees, geocentric). */
export const PAIR_MAX_SEPARATION_DEG = 5;
export const DANJON = 1.02;

const DAY = 86_400;
const DEG = Math.PI / 180;

/** Heliocentric ecliptic J2000 position (km) of `id` at TDB t, or null where the ephemeris has none. */
export type PositionAt = (id: number, t: number) => Float64Array | null;

/** Positions from an ephemeris whose chunks for the window are loaded (`loadWindow`). */
export function positionsFrom(eph: Ephemeris): PositionAt {
  const buf = new Float64Array(6);
  return (id, t) => {
    if (id === SUN) return new Float64Array(3);
    return eph.peek(id, t, buf) === "ok" ? buf.slice(0, 3) : null;
  };
}

/** Loads the chunks the window touches for the Sun, Moon and planets. */
export async function loadWindow(eph: Ephemeris, start: number, end: number): Promise<void> {
  const ids = [EARTH, MOON, ...PLANETS].filter((id) => eph.has(id));
  const step = 365.25 * DAY;
  for (let t = start; t < end + step; t += step) await eph.load(Math.min(t, end), ids);
}

const sub = (a: Float64Array, b: Float64Array): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: number[]): number => Math.sqrt(dot(a, a));

/** Geocentric ecliptic longitude (radians) and latitude of `id` at t. */
function geocentric(pos: PositionAt, id: number, t: number): { lon: number; lat: number } | null {
  const e = pos(EARTH, t);
  const p = pos(id, t);
  if (!e || !p) return null;
  const v = sub(p, e);
  return { lon: Math.atan2(v[1]!, v[0]!), lat: Math.atan2(v[2]!, Math.hypot(v[0]!, v[1]!)) };
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Instants in [start, end] where f (an angle, radians) crosses zero going through small values (not the +-180 degree
 * wrap), on a grid of `step` seconds, each refined by bisection to `tol` seconds.
 */
export function zeroCrossings(
  f: (t: number) => number | null,
  start: number,
  end: number,
  step = DAY,
  tol = 30,
): number[] {
  const out: number[] = [];
  let t0 = start;
  let f0 = f(t0);
  for (let t1 = Math.min(start + step, end); t0 < end; t1 = Math.min(t1 + step, end)) {
    const f1 = f(t1);
    if (
      f0 !== null &&
      f1 !== null &&
      Math.sign(f0) !== Math.sign(f1) &&
      Math.abs(f0) < Math.PI / 2 &&
      Math.abs(f1) < Math.PI / 2
    ) {
      let a = t0;
      let b = t1;
      let fa = f0;
      while (b - a > tol) {
        const m = (a + b) / 2;
        const fm = f(m);
        if (fm === null) break;
        if (Math.sign(fm) === Math.sign(fa)) {
          a = m;
          fa = fm;
        } else b = m;
      }
      out.push((a + b) / 2);
    }
    t0 = t1;
    f0 = f1;
    if (t1 >= end) break;
  }
  return out;
}

/** The t in [a, b] minimising f (unimodal there), golden section to `tol` seconds. */
export function minimise(f: (t: number) => number, a: number, b: number, tol = 1): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > tol) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

/** Distance (km) of point p from the line through a and b. */
function fromLine(p: number[], a: Float64Array, b: Float64Array): number {
  const u = sub(b, a);
  const w = [p[0]! - a[0]!, p[1]! - a[1]!, p[2]! - a[2]!];
  const k = dot(w, u) / dot(u, u);
  return len([w[0]! - k * u[0]!, w[1]! - k * u[1]!, w[2]! - k * u[2]!]);
}

/** The solar eclipse around the new Moon near t, or null when the penumbra misses Earth. */
export function solarEclipse(pos: PositionAt, near: number): SkyEvent | null {
  const rs = BODIES[10].radiusKm;
  const rm = BODIES[301].radiusKm;
  const re = BODIES[399].radiusKm;
  const axisMiss = (t: number): number => {
    const e = pos(EARTH, t)!;
    const m = pos(MOON, t)!;
    return fromLine([e[0]!, e[1]!, e[2]!], new Float64Array(3), m);
  };
  const t = minimise(axisMiss, near - DAY / 2, near + DAY / 2);
  const e = pos(EARTH, t)!;
  const m = pos(MOON, t)!;
  const d = axisMiss(t);
  const dsm = len([m[0]!, m[1]!, m[2]!]);
  // along the axis from the Moon to Earth's nearest point
  const L = len(sub(e, m)) - re;
  const penumbra = rm + (L * (rs + rm)) / dsm;
  const umbra = rm - (L * (rs - rm)) / dsm; // negative: the antumbra (annular)
  if (d > re + penumbra) return null;
  let type: string;
  if (d > re + Math.abs(umbra)) type = "Partial";
  else type = umbra > 0 ? "Total" : "Annular";
  return {
    t,
    kind: "solar-eclipse",
    label: `${type} solar eclipse`,
    bodies: [SUN, MOON, EARTH],
    detail: type.toLowerCase(),
  };
}

/** The lunar eclipse around the full Moon near t, or null when the Moon misses Earth's penumbra. */
export function lunarEclipse(pos: PositionAt, near: number): SkyEvent | null {
  const rs = BODIES[10].radiusKm;
  const rm = BODIES[301].radiusKm;
  const re = BODIES[399].radiusKm;
  const offAxis = (t: number): number => {
    const e = pos(EARTH, t)!;
    const m = pos(MOON, t)!;
    return fromLine([m[0]!, m[1]!, m[2]!], new Float64Array(3), e);
  };
  const t = minimise(offAxis, near - DAY / 2, near + DAY / 2);
  const e = pos(EARTH, t)!;
  const m = pos(MOON, t)!;
  const d = offAxis(t);
  const dse = len([e[0]!, e[1]!, e[2]!]);
  const L = len(sub(m, e));
  const umbra = DANJON * (re - (L * (rs - re)) / dse);
  const penumbra = DANJON * (re + (L * (rs + re)) / dse);
  if (d - rm > penumbra) return null;
  const type = d + rm <= umbra ? "Total" : d - rm < umbra ? "Partial" : "Penumbral";
  return {
    t,
    kind: "lunar-eclipse",
    label: `${type} lunar eclipse`,
    bodies: [MOON, EARTH, SUN],
    detail: type.toLowerCase(),
  };
}

/** The Moon's elongation from the Sun in longitude, wrapped, minus `phase` (0 new Moon, pi full Moon). */
function phaseFn(pos: PositionAt, phase: number): (t: number) => number | null {
  return (t) => {
    const m = geocentric(pos, MOON, t);
    const s = geocentric(pos, SUN, t);
    return m && s ? wrap(m.lon - s.lon - phase) : null;
  };
}

/** Every sky event in [start, end] (TDB s), by time. Catalog events count by their UTC date's midnight. */
export function findEvents(
  pos: PositionAt,
  start: number,
  end: number,
  catalog: readonly CatalogEventIn[] = [],
  has: (id: number) => boolean = () => true,
): SkyEvent[] {
  const out: SkyEvent[] = [];
  if (has(MOON) && has(EARTH)) {
    for (const t of zeroCrossings(phaseFn(pos, 0), start, end)) {
      const e = solarEclipse(pos, t);
      if (e && e.t >= start && e.t <= end) out.push(e);
    }
    for (const t of zeroCrossings(phaseFn(pos, Math.PI), start, end)) {
      const e = lunarEclipse(pos, t);
      if (e && e.t >= start && e.t <= end) out.push(e);
    }
  }
  const name = (id: number): string => BODIES[id as keyof typeof BODIES]?.name ?? String(id);
  for (const p of OUTER) {
    if (!has(p)) continue;
    const f = (t: number): number | null => {
      const a = geocentric(pos, p, t);
      const s = geocentric(pos, SUN, t);
      return a && s ? wrap(a.lon - s.lon - Math.PI) : null;
    };
    for (const t of zeroCrossings(f, start, end))
      out.push({ t, kind: "opposition", label: `${name(p)} at opposition`, bodies: [p, EARTH, SUN] });
  }
  const pairs: Array<[number, number]> = [];
  for (const p of PLANETS) pairs.push([SUN, p]);
  for (let i = 0; i < PLANETS.length; i++)
    for (let j = i + 1; j < PLANETS.length; j++) pairs.push([PLANETS[i]!, PLANETS[j]!]);
  for (const [a, b] of pairs) {
    if (!has(a) || !has(b)) continue;
    const f = (t: number): number | null => {
      const ga = geocentric(pos, a, t);
      const gb = geocentric(pos, b, t);
      return ga && gb ? wrap(gb.lon - ga.lon) : null;
    };
    for (const t of zeroCrossings(f, start, end)) {
      const ga = geocentric(pos, a, t)!;
      const gb = geocentric(pos, b, t)!;
      const sep = Math.abs(gb.lat - ga.lat) / DEG;
      if (a === SUN) {
        // inferior (between Earth and the Sun) or superior conjunction for Mercury and Venus; plain for the rest
        const inner = b === 199 || b === 299;
        const pb = pos(b, t)!;
        const pe = pos(EARTH, t)!;
        // inferior: the planet nearer Earth than the Sun is
        const nearer = len(sub(pb, pe)) < len([pe[0]!, pe[1]!, pe[2]!]);
        const which = inner ? (nearer ? "inferior " : "superior ") : "";
        out.push({
          t,
          kind: "conjunction",
          label: `${name(b)} at ${which}conjunction with the Sun`,
          bodies: [b, SUN],
          detail: `${sep.toFixed(1)} deg`,
        });
      } else if (sep <= PAIR_MAX_SEPARATION_DEG) {
        out.push({
          t,
          kind: "conjunction",
          label: `${name(a)} and ${name(b)} in conjunction`,
          bodies: [a, b],
          detail: `${sep.toFixed(1)} deg`,
        });
      }
    }
  }
  for (const c of catalog) {
    if (c.kind !== "flyby" && c.kind !== "arrival") continue;
    const t = parseUtc(`${c.date}T00:00:00Z`);
    if (t < start || t > end) continue;
    out.push({ t, kind: c.kind, label: `${c.name}: ${c.label}`, bodies: [c.id] });
  }
  return out.sort((x, y) => x.t - y.t || x.label.localeCompare(y.label));
}

/** The event after (dir 1) or before (dir -1) time t, strictly; undefined at either end. */
export function stepEvent(events: readonly SkyEvent[], t: number, dir: 1 | -1): SkyEvent | undefined {
  return dir > 0 ? events.find((e) => e.t > t + 1) : [...events].reverse().find((e) => e.t < t - 1);
}
