// T-120 (VN-EXT-018): the NOAA SWPC OVATION aurora map as a texture over Earth. Pure: the scene uploads the texels.
// The texture uses Earth's own map layout (equirectangular, longitude -180 at u = 0 to +180 east at u = 1, latitude
// -90 at the first row), one texel per OVATION grid point, so it lies on the rotating Earth with Earth's map.

import { tdbFromIso } from "./cme";
import { AURORA_MIN, type OvationFile } from "./types";

export { AURORA_MIN };
/** At and above this chance the oval is fully opaque. */
export const AURORA_FULL = 50;
export const AURORA_COLS = 360;
export const AURORA_ROWS = 181;

/** The loaded map with its span as TDB seconds since J2000. */
export type Aurora = OvationFile & { t0: number; t1: number };

export function auroraOf(f: OvationFile | null): Aurora | null {
  return f ? { ...f, t0: tdbFromIso(f.observed), t1: tdbFromIso(f.forecast) } : null;
}

/** True while the time shown is within the served span (observed..forecast). */
export function auroraAt(a: Aurora | null, t: number): boolean {
  return a !== null && t >= a.t0 && t <= a.t1;
}

/** RGBA texels, AURORA_COLS x AURORA_ROWS: green, turning red toward certainty; alpha from the chance. */
export function auroraTexels(
  f: OvationFile,
  out: Uint8Array<ArrayBuffer> = new Uint8Array(4 * AURORA_COLS * AURORA_ROWS),
): Uint8Array<ArrayBuffer> {
  out.fill(0);
  f.lats.forEach((lat, k) => {
    const row = f.rows[k]!;
    const base = (lat + 90) * AURORA_COLS;
    for (let lon = 0; lon < 360; lon++) {
      const v = row[lon]!;
      if (v < AURORA_MIN) continue;
      const red = Math.min(1, Math.max(0, (v - AURORA_FULL) / AURORA_FULL));
      const i = 4 * (base + ((lon + 180) % 360));
      out[i] = Math.round(70 + 185 * red);
      out[i + 1] = Math.round(255 - 175 * red);
      out[i + 2] = Math.round(130 - 40 * red);
      out[i + 3] = Math.round(255 * Math.min(1, v / AURORA_FULL));
    }
  });
  return out;
}
