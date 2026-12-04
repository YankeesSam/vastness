// T-140 (VN-EXT-031): rover traverses from the public mission maps (MMGIS, mars.nasa.gov/mmgis-maps): the waypoint
// GeoJSON each rover team publishes, one point per localization with its sol, planetocentric latitude and east
// longitude (degrees) and the total distance driven (m). Pure: the URLs, the waypoints read from an answer, and the
// track written to public/traverse/<site>.json. The fetch is tools/traverse/build.ts.

export interface Rover {
  /** Landing site ID in data/landings.json. */
  site: number;
  name: string;
  url: string;
  /** Landing instant, UTC (spacecraft event time): sol 0 starts the count. */
  landingUtc: string;
  credit: string;
}

export const ROVERS: readonly Rover[] = [
  {
    site: 8000044,
    name: "Curiosity",
    url: "https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_waypoints.json",
    landingUtc: "2012-08-06T05:17:57Z",
    credit: "NASA/JPL-Caltech (MSL MMGIS waypoints)",
  },
  {
    site: 8000046,
    name: "Perseverance",
    url: "https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json",
    landingUtc: "2021-02-18T20:44:00Z",
    credit: "NASA/JPL-Caltech (Mars 2020 MMGIS waypoints)",
  },
];

/** A Mars solar day, s. */
export const SOL_SECONDS = 88775.244;

export interface Waypoint {
  sol: number;
  lat: number;
  lon: number;
  /** Total distance driven, m. */
  distM: number;
}

/** The file written per rover. `points` are [sol, lat, lon, distance m], in drive order. */
export interface TraverseFile {
  site: number;
  name: string;
  source: string;
  credit: string;
  retrieved: string;
  landingUtc: string;
  solSeconds: number;
  points: number[][];
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/**
 * The waypoints of an MMGIS answer, in file (drive) order. Localizations without a total distance (mid-drive and
 * interpolated fixes carry 0, and a few others restart the count) are dropped: the total never goes down.
 */
export function parseWaypoints(json: unknown): Waypoint[] {
  const fs = (json as { features?: unknown })?.features;
  if (!Array.isArray(fs)) throw new Error("waypoints: not a GeoJSON FeatureCollection");
  const out: Waypoint[] = [];
  for (const f of fs as Array<{ properties?: Record<string, unknown> }>) {
    const p = f?.properties ?? {};
    const sol = num(p.sol);
    const lat = num(p.lat);
    const lon = num(p.lon);
    const distM = num(p.dist_total_m);
    if (sol === null || lat === null || lon === null || distM === null) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 360) continue;
    const prev = out.at(-1);
    if (prev && (distM < prev.distM || sol < prev.sol)) continue;
    out.push({ sol, lat, lon: lon > 180 ? lon - 360 : lon, distM });
  }
  if (out.length < 2) throw new Error(`waypoints: only ${out.length} usable`);
  return out;
}

/** The track file: points rounded (1e-6 degree is 6 cm on Mars; 0.1 m), repeated positions merged. */
export function toTraverse(rover: Rover, wps: readonly Waypoint[], retrieved: string): TraverseFile {
  const points: number[][] = [];
  for (const w of wps) {
    const p = [w.sol, Number(w.lat.toFixed(6)), Number(w.lon.toFixed(6)), Number(w.distM.toFixed(1))];
    const last = points.at(-1);
    if (last && last[1] === p[1] && last[2] === p[2]) {
      last[0] = p[0]!; // the same spot again: keep its latest sol and distance
      last[3] = p[3]!;
      continue;
    }
    points.push(p);
  }
  return {
    site: rover.site,
    name: rover.name,
    source: rover.url,
    credit: rover.credit,
    retrieved,
    landingUtc: rover.landingUtc,
    solSeconds: SOL_SECONDS,
    points,
  };
}
