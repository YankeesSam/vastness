import { MAX_DISTANCE_KM, MAX_ELEVATION, MIN_DISTANCE_KM } from "../camera/orbit";
import type { ScaleMode } from "../scale/mapping";
import { PLANET_COVERAGE, RATE_LADDER } from "../time/clock";
import { formatUtc, parseUtc } from "../time/scales";
import { DEFAULT_LIGHT_FROM } from "../lighttime";
import { GALAXY, isPathCentre, type PathFrame } from "../pathframe";

// VN-UI-002, VN-WEB-002: the view state as a URL fragment, so a link reopens the same view. The fragment never
// reaches a server. It is versioned (v=1 first), compact and readable:
//
//   v=1&t=2026-01-01T12:34:56.789Z&r=86400&p=1&s=-31&c=399,1200000,30,-25&l=bmo
//
//   t  simulation time, UTC to the millisecond         r  rate, simulation seconds per real second
//   p  1 paused, 0 playing                                s  selected object (Horizons ID), empty for none
//   c  camera: target ID, distance km, azimuth and elevation in degrees
//   l  layers that are on: b bodies, u surface textures (VN-SCN-006), l labels, m markers, o orbits, t trails, d distance callouts, s stars,
//      w space weather (VN-EXT-005; links made before it open with it off), k comets (VN-EXT-015, likewise),
//      f dwarf planets (VN-SCN-008, likewise), n major moons (VN-SCN-008, likewise), g surface names (VN-EXT-008, likewise),
//      h topography (VN-SCN-006, likewise), a small bodies (VN-EXT-010, likewise),
//      r Deep Space Network snapshot (VN-EXT-012, likewise), p Lagrange points and Hill spheres (VN-SCN-011, likewise),
//      j drawn where Earth sees them (VN-SCN-012, likewise), q light sphere (VN-SCN-013, likewise)
//   y  the light sphere's date, YYYY-MM-DD (VN-SCN-013); left out for the default, 2000-01-01
//   x  scale: e exaggerated, t true; left out for true scale (links made before it still open, VN-SCL-002)
//   q, a, o  a challenge's question and answer test (VN-WEB-008, challenge.ts)
//
// Decoding checks each field on its own and drops what does not pass, so a damaged link still opens what it can.
// A different or missing version gives nothing.

export const FRAGMENT_VERSION = 1;

/** Longest fragment decoded; anything longer is not ours. */
const MAX_LENGTH = 4096; // a question of 200 characters takes up to 9 each when escaped (VN-WEB-008)

export type FragmentLayer =
  | "bodies"
  | "textures"
  | "labels"
  | "markers"
  | "orbits"
  | "trails"
  | "callouts"
  | "stars"
  | "spaceweather"
  | "comets"
  | "dwarfs"
  | "asteroids"
  | "moons"
  | "names"
  | "topography"
  | "smallbodies"
  | "dsn"
  | "hazard"
  | "heliosphere"
  | "exoplanets"
  | "milkyway"
  | "gravity"
  | "lighttime"
  | "lightsphere"
  | "constellations"
  | "transitzone"
  | "meteors"
  | "habitable"
  | "wobble"
  | "uncertainty"
  | "beyond"
  | "currentsheet"
  | "dust"
  | "ism";

// T-255, T-283: c and z took the last two lower-case letters; T-269 widened the l= pattern to upper case (M).
const LAYER_LETTERS: readonly [FragmentLayer, string][] = [
  ["bodies", "b"],
  ["textures", "u"],
  ["labels", "l"],
  ["markers", "m"],
  ["orbits", "o"],
  ["trails", "t"],
  ["callouts", "d"],
  ["stars", "s"],
  ["spaceweather", "w"],
  ["comets", "k"],
  ["dwarfs", "f"],
  ["asteroids", "v"],
  ["moons", "n"],
  ["names", "g"],
  ["topography", "h"],
  ["smallbodies", "a"],
  ["dsn", "r"],
  ["hazard", "i"],
  ["heliosphere", "e"],
  ["exoplanets", "x"],
  ["milkyway", "y"],
  ["gravity", "p"],
  ["lighttime", "j"],
  ["lightsphere", "q"],
  ["constellations", "c"],
  ["transitzone", "z"],
  ["meteors", "M"],
  ["habitable", "H"],
  ["wobble", "W"],
  ["uncertainty", "U"],
  ["beyond", "B"],
  ["currentsheet", "C"],
  ["dust", "D"],
  ["ism", "I"],
];

export interface FragmentCamera {
  target: number;
  distanceKm: number;
  /** rad */
  azimuth: number;
  /** rad */
  elevation: number;
}

export interface ViewFragment {
  /** TDB seconds since J2000. */
  t: number;
  rate: number;
  paused: boolean;
  selection: number | null;
  cam: FragmentCamera | null;
  layers: Record<FragmentLayer, boolean>;
  /** Absent means true scale. */
  scale?: ScaleMode;
  /** VN-SCN-013: the light sphere's date, TDB s (a UTC midnight); absent means the default. */
  lightFrom?: number;
  /** VN-SCN-014, VN-SCN-015: the body the paths are seen from (z=399, z=399r turning, z=0 the Galaxy); absent means none. */
  pathFrame?: PathFrame;
}

/** VN-SCN-013: the earliest light sphere date a link may give. */
const LIGHT_FROM_MIN = parseUtc("1000-01-01T00:00:00Z");

const DEG = Math.PI / 180;
const MAX_RATE = RATE_LADDER[RATE_LADDER.length - 1]!.rate;

/** Shortest decimal that keeps `digits` significant digits. */
const sig = (x: number, digits: number): string => String(Number(x.toPrecision(digits)));
const deg = (rad: number): string => String(Number((rad / DEG).toFixed(5)));

/** The camera field's value: target, distance km (7 digits), azimuth and elevation in degrees. */
export function encodeCamera(c: FragmentCamera): string {
  return `${c.target},${sig(c.distanceKm, 7)},${deg(c.azimuth)},${deg(c.elevation)}`;
}

export function encodeFragment(v: ViewFragment): string {
  const parts = [`v=${FRAGMENT_VERSION}`, `t=${formatUtc(v.t, 3)}`, `r=${sig(v.rate, 12)}`];
  parts.push(`p=${v.paused ? 1 : 0}`);
  parts.push(`s=${v.selection ?? ""}`);
  if (v.cam) parts.push(`c=${encodeCamera(v.cam)}`);
  parts.push(
    `l=${LAYER_LETTERS.filter(([k]) => v.layers[k])
      .map(([, l]) => l)
      .join("")}`,
  );
  if (v.scale === "exaggerated") parts.push("x=e");
  if (v.lightFrom !== undefined && v.lightFrom !== DEFAULT_LIGHT_FROM)
    parts.push(`y=${formatUtc(v.lightFrom, 0).slice(0, 10)}`);
  if (v.pathFrame && v.pathFrame.centre !== null)
    parts.push(`z=${v.pathFrame.centre}${v.pathFrame.rotating ? "r" : ""}`);
  return parts.join("&");
}

/** The raw fields of a fragment, unescaped, or null when it is empty, too long or badly escaped. */
export function fragmentFields(s: string): Map<string, string> | null {
  const raw = s.startsWith("#") ? s.slice(1) : s;
  if (raw.length === 0 || raw.length > MAX_LENGTH) return null;
  const out = new Map<string, string>();
  for (const pair of raw.split("&")) {
    const i = pair.indexOf("=");
    if (i <= 0) continue;
    try {
      out.set(pair.slice(0, i), decodeURIComponent(pair.slice(i + 1)));
    } catch {
      return null;
    }
  }
  return out;
}

const INT = /^-?\d{1,10}$/;

/** The fields of `s` that pass, keyed as in ViewFragment. `known` says whether an object ID exists. */
export function decodeFragment(s: string, known: (id: number) => boolean): Partial<ViewFragment> {
  const f = fragmentFields(s);
  if (!f || f.get("v") !== String(FRAGMENT_VERSION)) return {};
  const out: Partial<ViewFragment> = {};

  const t = f.get("t");
  if (t !== undefined) {
    try {
      const v = parseUtc(t.replace(/Z$/, ""));
      // the millisecond rounding at an edge may land just outside; a second of slack, then held to the edge
      if (v >= PLANET_COVERAGE.start - 1 && v <= PLANET_COVERAGE.end + 1) {
        out.t = Math.min(PLANET_COVERAGE.end, Math.max(PLANET_COVERAGE.start, v));
      }
    } catch {
      // dropped
    }
  }

  const r = Number(f.get("r"));
  if (f.has("r") && Number.isFinite(r) && Math.abs(r) <= MAX_RATE) out.rate = r;

  const p = f.get("p");
  if (p === "1" || p === "0") out.paused = p === "1";

  const sel = f.get("s");
  if (sel === "") out.selection = null;
  else if (sel !== undefined && INT.test(sel) && known(Number(sel))) out.selection = Number(sel);

  const c = f.get("c")?.split(",");
  if (c && c.length === 4 && INT.test(c[0]!)) {
    const [target, d, az, el] = c.map(Number) as [number, number, number, number];
    if (
      known(target) &&
      Number.isFinite(d) &&
      d >= MIN_DISTANCE_KM &&
      d <= MAX_DISTANCE_KM &&
      Number.isFinite(az) &&
      Number.isFinite(el)
    ) {
      const elevation = Math.min(MAX_ELEVATION, Math.max(-MAX_ELEVATION, el * DEG));
      out.cam = { target, distanceKm: d, azimuth: az * DEG, elevation };
    }
  }

  const l = f.get("l");
  if (l !== undefined && /^[a-zA-Z]{0,52}$/.test(l)) {
    out.layers = Object.fromEntries(LAYER_LETTERS.map(([k, letter]) => [k, l.includes(letter)])) as Record<
      FragmentLayer,
      boolean
    >;
  }
  const x = f.get("x");
  if (x === "e" || x === "t") out.scale = x === "e" ? "exaggerated" : "true";
  const y = f.get("y");
  if (y !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(y)) {
    try {
      const v = parseUtc(`${y}T00:00:00Z`);
      if (v >= LIGHT_FROM_MIN && v <= PLANET_COVERAGE.end) out.lightFrom = v;
    } catch {
      // dropped
    }
  }
  const z = f.get("z");
  const zm = z === undefined ? null : /^(\d+)(r?)$/.exec(z);
  if (zm && isPathCentre(Number(zm[1])))
    out.pathFrame = { centre: Number(zm[1]), rotating: zm[2] === "r" && Number(zm[1]) !== GALAXY };
  return out;
}
