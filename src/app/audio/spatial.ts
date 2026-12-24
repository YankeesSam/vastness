import type { SceneObject } from "../../scene/bodies/positions";

// T-280 (VN-ACC-005): what is heard around the camera. Every few seconds the labelled objects near the view direction
// sound once each, from left to right, each from its own direction; the selected object sounds twice, wherever it is.
// The pitch tells the kind of object. Pure: no DOM, no Web Audio.

/** An object from the camera, km in the camera's axes: x right, y up, -z ahead (as Web Audio's listener has them). */
export interface Bearing {
  id: number;
  kind: SceneObject["kind"];
  x: number;
  y: number;
  z: number;
  priority: number;
  selected: boolean;
}

export interface Direction {
  x: number;
  y: number;
  z: number;
}

/** Objects farther than this from the view direction are silent, degrees. */
export const HEARD_WITHIN_DEG = 60;
/** At most this many sound in a sweep. */
export const MAX_HEARD = 8;

const DEG = 180 / Math.PI;

/** The unit vector toward the object: distance does not change the loudness, only the words tell it. */
export function pan(b: Direction): Direction {
  const d = Math.hypot(b.x, b.y, b.z);
  return d > 0 ? { x: b.x / d, y: b.y / d, z: b.z / d } : { x: 0, y: 0, z: -1 };
}

const offAxisDeg = (b: Direction): number => Math.acos(Math.min(1, Math.max(-1, -pan(b).z))) * DEG;
/** Degrees right of ahead (left negative) and up. */
const azimuthDeg = (b: Direction): number => Math.atan2(b.x, -b.z) * DEG;
const elevationDeg = (b: Direction): number => Math.asin(Math.min(1, Math.max(-1, pan(b).y))) * DEG;

/** The objects of a sweep: the selected one and the most important of those near the view direction, left to right. */
export function heard(all: readonly Bearing[]): Bearing[] {
  return all
    .filter((b) => b.selected || offAxisDeg(b) <= HEARD_WITHIN_DEG)
    .sort((a, b) => Number(b.selected) - Number(a.selected) || b.priority - a.priority)
    .slice(0, MAX_HEARD)
    .sort((a, b) => azimuthDeg(a) - azimuthDeg(b));
}

const HZ: Readonly<Record<SceneObject["kind"], number>> = {
  body: 262,
  dwarf: 330,
  asteroid: 330,
  moon: 392,
  landing: 392,
  comet: 523,
  spacecraft: 784,
  satellite: 784,
  star: 1047,
};

/** Low for the Sun, then planets, dwarf planets and asteroids, moons, comets, spacecraft, up to the far stars. */
export const toneHz = (b: Pick<Bearing, "id" | "kind">): number => (b.id === 10 ? 131 : HZ[b.kind]);

/** The direction in words: "ahead", "24° left, 12° up", "behind". */
export function whereText(b: Direction): string {
  if (offAxisDeg(b) > 120) return "behind";
  const az = Math.round(azimuthDeg(b));
  const el = Math.round(elevationDeg(b));
  const parts = [];
  if (Math.abs(az) >= 3) parts.push(`${Math.abs(az)}° ${az < 0 ? "left" : "right"}`);
  if (Math.abs(el) >= 3) parts.push(`${Math.abs(el)}° ${el < 0 ? "down" : "up"}`);
  return parts.length ? parts.join(", ") : "ahead";
}
