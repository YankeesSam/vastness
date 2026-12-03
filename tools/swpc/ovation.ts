// T-120 (VN-EXT-018): NOAA SWPC's OVATION aurora map (json/ovation_aurora_latest.json: { "Observation Time",
// "Forecast Time", coordinates: [[lon, lat, aurora], ...] }, every whole degree, lon 0..359 east, lat -90..90,
// aurora the percent chance of visible aurora) reduced to the latitude rows that reach the shown minimum.
// Pure: tools/swpc/build.ts fetches.

import { AURORA_MIN, type OvationFile } from "../../src/core/spaceweather/types.ts";

/** "2026-12-03T14:14:00Z" -> "2026-12-03T14:14Z". */
function minute(v: unknown): string {
  if (typeof v !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?Z$/.test(v))
    throw new Error(`OVATION: bad time ${String(v)}`);
  return `${v.slice(0, 16)}Z`;
}

export function buildOvation(raw: unknown, meta: { retrieved: string; source: string; credit: string }): OvationFile {
  const r = raw as Record<string, unknown>;
  const observed = minute(r["Observation Time"]);
  const forecast = minute(r["Forecast Time"]);
  const grid = Array.from({ length: 181 }, () => new Array<number>(360).fill(-1));
  const coords = Array.isArray(r.coordinates) ? (r.coordinates as unknown[]) : [];
  for (const c of coords) {
    const [lon, lat, v] = Array.isArray(c) ? (c as unknown[]) : [];
    if (
      !Number.isInteger(lon) ||
      !Number.isInteger(lat) ||
      typeof v !== "number" ||
      !Number.isFinite(v) ||
      (lon as number) < 0 ||
      (lon as number) > 359 ||
      Math.abs(lat as number) > 90
    )
      throw new Error(`OVATION: bad grid point ${JSON.stringify(c)}`);
    grid[(lat as number) + 90]![lon as number] = v;
  }
  if (coords.length !== 360 * 181 || grid.some((row) => row.includes(-1)))
    throw new Error(`OVATION: not the full 1 degree grid (${coords.length} points)`);
  const lats: number[] = [];
  const rows: number[][] = [];
  let droppedMax = 0;
  grid.forEach((row, k) => {
    const max = Math.max(...row);
    if (max >= AURORA_MIN) {
      lats.push(k - 90);
      rows.push(row);
    } else droppedMax = Math.max(droppedMax, max);
  });
  return {
    source: meta.source,
    credit: meta.credit,
    retrieved: meta.retrieved,
    observed,
    forecast,
    rule: `latitude rows with a chance of at least ${AURORA_MIN} percent somewhere; the rest are below the drawn minimum`,
    droppedMax,
    lats,
    rows,
  };
}
