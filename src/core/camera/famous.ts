import { sceneFromEcliptic } from "../frames";
import type { FragmentCamera } from "../share/fragment";
import { parseUtc } from "../time/scales";
import { MAX_DISTANCE_KM, directionAngles } from "./orbit";

// T-247 (VN-TIM-006): famous views. Each sets the time to when a spacecraft took a celebrated picture and puts the
// camera where the spacecraft was, looking at what it photographed: the orbit camera centres the subject and stands
// back along the direction to the spacecraft, at the spacecraft's distance. A view whose spacecraft is not stored is
// not offered.

export type FamousId = "pale-blue-dot" | "earthrise" | "earth-smiled";

export interface FamousView {
  id: FamousId;
  name: string;
  /** The spacecraft the picture was taken from; null where Horizons has no trajectory for it. */
  craft: number | null;
  /** What it looked at. */
  subject: number;
  /** When, UTC. */
  utc: string;
  /** One sentence on what the picture was. */
  text: string;
}

export const FAMOUS_VIEWS: readonly FamousView[] = [
  {
    id: "pale-blue-dot",
    name: "Pale Blue Dot",
    craft: -31,
    subject: 399,
    // the family portrait frames were taken around 04:48 UTC (NASA JPL, PIA00452)
    utc: "1990-02-14T04:48:00Z",
    text: "Voyager 1 turned its camera back from about 40 AU and caught Earth as a single pixel in a band of scattered sunlight, the picture Carl Sagan called the Pale Blue Dot.",
  },
  {
    id: "earthrise",
    name: "Earthrise",
    // Horizons has Apollo 8's S-IVB stage (-399080) but not the command module the picture was taken from
    craft: null,
    subject: 399,
    utc: "1968-12-24T16:40:00Z",
    text: "Apollo 8's crew saw Earth rise over the Moon's limb on their fourth orbit and photographed it.",
  },
  {
    id: "earth-smiled",
    name: "The Day the Earth Smiled",
    craft: -82,
    subject: 399,
    // Cassini's imaging of the backlit Saturn system began 2013-07-19 21:27 UTC (NASA JPL, PIA17172)
    utc: "2013-07-19T21:27:00Z",
    text: "From Saturn's shadow, Cassini photographed the backlit planet and its rings with Earth a pale dot beyond them, while people on Earth were invited to wave back.",
  },
];

/** Heliocentric ecliptic J2000 position (km) of `id` at TDB t, or null where there is none. */
export type PositionFn = (id: number, t: number) => ArrayLike<number> | null;

/** The views offered: those whose spacecraft the ephemeris holds at the view's time. */
export function offeredViews(has: (id: number, t: number) => boolean): FamousView[] {
  return FAMOUS_VIEWS.filter((v) => v.craft !== null && has(v.craft, parseUtc(v.utc)));
}

const dir = new Float64Array(3);
const ang = new Float64Array(2);

/** The view's time (TDB s) and camera: centred on the subject, the eye at the spacecraft. Null without positions. */
export function famousCamera(v: FamousView, pos: PositionFn): { t: number; camera: FragmentCamera } | null {
  if (v.craft === null) return null;
  const t = parseUtc(v.utc);
  const c = pos(v.craft, t);
  const s = pos(v.subject, t);
  if (!c || !s) return null;
  sceneFromEcliptic([c[0]! - s[0]!, c[1]! - s[1]!, c[2]! - s[2]!], dir);
  const d = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
  directionAngles(dir[0]!, dir[1]!, dir[2]!, ang);
  return {
    t,
    camera: { target: v.subject, distanceKm: Math.min(d, MAX_DISTANCE_KM), azimuth: ang[0]!, elevation: ang[1]! },
  };
}
