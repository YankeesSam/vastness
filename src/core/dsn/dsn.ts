import { bodyToEcliptic } from "../rotation";
import { parseUtc } from "../time/scales";
import type { DsnFile } from "./types";

// T-110 (VN-EXT-012): the Deep Space Network snapshot in the scene. A complex's place is its geodetic latitude and
// longitude on the WGS84 ellipsoid (height left out: under 1 km), turned with Earth by the IAU rotation model
// (src/core/rotation.ts, within about 0.1 deg). The snapshot is one instant: its links are shown only near it.

export const WGS84_A_KM = 6378.137;
const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

/** Tracking passes last hours; one hour either side of the snapshot still describes what the dishes were doing. */
export const SNAPSHOT_WINDOW_S = 3600;

const axes = new Float64Array(9);

/** A complex's offset from Earth's centre in ecliptic J2000, km, at TDB time t (into out); false without a model. */
export function stationOffset(place: { lat: number; lon: number }, t: number, out: Float64Array, o = 0): boolean {
  if (!bodyToEcliptic(399, t, axes)) return false;
  const lat = place.lat * DEG;
  const lon = place.lon * DEG;
  const n = WGS84_A_KM / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  const x = n * Math.cos(lat) * Math.cos(lon);
  const y = n * Math.cos(lat) * Math.sin(lon);
  const z = n * (1 - E2) * Math.sin(lat);
  for (let k = 0; k < 3; k++) out[o + k] = axes[3 * k]! * x + axes[3 * k + 1]! * y + axes[3 * k + 2]! * z;
  return true;
}

/** The snapshot instant, TDB seconds since J2000. */
export function snapshotTdb(file: Pick<DsnFile, "time">): number {
  return parseUtc(file.time.replace(/Z$/, ""));
}

/** True when t is near enough the snapshot for its links to be shown. */
export function linksAt(file: Pick<DsnFile, "time">, t: number): boolean {
  return Math.abs(t - snapshotTdb(file)) <= SNAPSHOT_WINDOW_S;
}
