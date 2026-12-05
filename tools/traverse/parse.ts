// T-140 (VN-EXT-031): rover traverses from the public mission maps (MMGIS, mars.nasa.gov/mmgis-maps): the waypoint
// GeoJSON each rover team publishes, one point per localization with its sol, planetocentric latitude and east
// longitude (degrees) and the total distance driven (m). T-149: Spirit and Opportunity from the PDS Geosciences Node's
// interpolated MER traverses (MER Analyst's Notebook, Tim Parker's science-team localizations): a zipped shapefile
// whose dBASE table has one row per drive with its end sol and latitude and longitude on the Mars 2000 sphere; the
// distance is measured along that path. Pure apart from node:zlib (the zip): the URLs, the waypoints read from an
// answer, and the track written to public/traverse/<site>.json. The fetch is tools/traverse/build.ts.

import { parseDbf, unzipOne } from "../names/parse.ts";

export interface Rover {
  /** Landing site ID in data/landings.json. */
  site: number;
  name: string;
  url: string;
  /** Landing instant, UTC: the landing sol starts the count. */
  landingUtc: string;
  /** The landing sol's number: 0 for MSL and Mars 2020, 1 for MER. */
  landingSol: number;
  /** MMGIS waypoint GeoJSON, or a PDS Geosciences MER traverse zip. */
  format: "mmgis" | "mer";
  credit: string;
}

const MER_TRAVERSE = "https://an.rsl.wustl.edu/mera/AN/meri/MER/traverse";

export const ROVERS: readonly Rover[] = [
  {
    site: 8000041,
    name: "Spirit",
    url: `${MER_TRAVERSE}/MERA_traverse.zip`,
    // as NASA announced it (the landing signal's arrival); within the half sol a waypoint's date is good to
    landingUtc: "2004-01-04T04:35:00Z",
    landingSol: 1,
    format: "mer",
    credit: "NASA/JPL-Caltech/Washington University (PDS Geosciences Node MER traverse, T. Parker)",
  },
  {
    site: 8000042,
    name: "Opportunity",
    url: `${MER_TRAVERSE}/MERB_traverse_5130.zip`,
    landingUtc: "2004-01-25T05:05:00Z",
    landingSol: 1,
    format: "mer",
    credit: "NASA/JPL-Caltech/Washington University (PDS Geosciences Node MER traverse, T. Parker)",
  },
  {
    site: 8000044,
    name: "Curiosity",
    url: "https://mars.nasa.gov/mmgis-maps/MSL/Layers/json/MSL_waypoints.json",
    landingUtc: "2012-08-06T05:17:57Z",
    landingSol: 0,
    format: "mmgis",
    credit: "NASA/JPL-Caltech (MSL MMGIS waypoints)",
  },
  {
    site: 8000046,
    name: "Perseverance",
    url: "https://mars.nasa.gov/mmgis-maps/M20/Layers/json/M20_waypoints.json",
    landingUtc: "2021-02-18T20:44:00Z",
    landingSol: 0,
    format: "mmgis",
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
  landingSol: number;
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

/**
 * The waypoints of a PDS Geosciences MER traverse zip: one per drive row, dated by its end sol (the sol the rover
 * reached the spot), with the distance along the path on the sphere named in the zip's .prj. Rows whose sol goes back
 * are dropped.
 */
export function parseMerZip(zip: Uint8Array): Waypoint[] {
  const prj = new TextDecoder().decode(unzipOne(zip, ".prj"));
  const m = /GEOGCS\[.*SPHEROID\[[^,]*,([0-9.]+),0(?:\.0)?\].*UNIT\[Degree/.exec(prj);
  if (!m) throw new Error(`MER traverse: not geographic degrees on a sphere: ${prj}`);
  const R = Number(m[1]);
  const out: Waypoint[] = [];
  let dist = 0;
  for (const row of parseDbf(unzipOne(zip, ".dbf"))) {
    const sol = Number(row.END_SOL);
    const lat = Number(row.LAT);
    const lon = Number(row.LON);
    if (![sol, lat, lon].every(Number.isFinite) || row.LAT === "" || Math.abs(lat) > 90) continue;
    const prev = out.at(-1);
    if (prev && sol < prev.sol) continue;
    if (prev) {
      // haversine on the sphere
      const a1 = (prev.lat * Math.PI) / 180;
      const a2 = (lat * Math.PI) / 180;
      const dl = ((lon - prev.lon) * Math.PI) / 180;
      const h = Math.sin((a2 - a1) / 2) ** 2 + Math.cos(a1) * Math.cos(a2) * Math.sin(dl / 2) ** 2;
      dist += 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    out.push({ sol, lat, lon: lon > 180 ? lon - 360 : lon, distM: dist });
  }
  if (out.length < 2) throw new Error(`MER traverse: only ${out.length} usable rows`);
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
    landingSol: rover.landingSol,
    solSeconds: SOL_SECONDS,
    points,
  };
}
