// T-140 (VN-EXT-031): rover traverses from the public mission maps (MMGIS, mars.nasa.gov/mmgis-maps): the waypoint
// GeoJSON each rover team publishes, one point per localization with its sol, planetocentric latitude and east
// longitude (degrees) and the total distance driven (m). T-149: Spirit and Opportunity from the PDS Geosciences Node's
// interpolated MER traverses (MER Analyst's Notebook, Tim Parker's science-team localizations): a zipped shapefile
// whose dBASE table has one row per drive with its end sol and latitude and longitude on the Mars 2000 sphere; the
// distance is measured along that path. T-172: Zhurong from the source data of Ding et al. 2022 (Nature Geoscience 15,
// 171): a spreadsheet with the rover's visually localized positions by sol, east and north metres from the lander,
// and its GNC mileage at each stop. T-193: Sojourner from the PDS Imaging Node's Mars Pathfinder rover camera index
// (RVEINDEX.TAB): each of the rover's 877 images with its UTC time and the rover's position then, metres north and east
// of the lander reference. Pure apart from node:zlib (the zip): the URLs, the waypoints read from an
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
  /** MMGIS waypoint GeoJSON, a PDS Geosciences MER traverse zip, Zhurong's source-data spreadsheet, or the Mars
   * Pathfinder rover camera index. */
  format: "mmgis" | "mer" | "zhurong" | "mpf";
  /** For positions given from the lander: its planetocentric latitude and east longitude, degrees. */
  origin?: { lat: number; lon: number };
  credit: string;
  /** The panel's note on how far the positions can be trusted, when the sol default does not fit. */
  precision?: string;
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
  {
    site: 8000047,
    name: "Zhurong",
    url: "https://static-content.springer.com/esm/art%3A10.1038%2Fs41561-022-00905-6/MediaObjects/41561_2022_905_MOESM2_ESM.xlsx",
    // 07:18 Beijing time on 15 May 2021 (CNSA); the paper's dates (sol 18 = 1 June, sol 23 = 6 June) count the
    // landing sol as sol 1
    landingUtc: "2021-05-14T23:18:00Z",
    landingSol: 1,
    format: "zhurong",
    // the frame's origin as the paper's supplement gives it (IAU 2000 Mars, planetocentric)
    origin: { lat: 25.066, lon: 109.925 },
    credit: "CNSA; Ding et al. 2022, Nature Geoscience 15, 171 (source data)",
  },
  {
    site: 8000039,
    name: "Mars Pathfinder and Sojourner",
    url: "https://pds.nasa.gov/data/mpfr-m-rvreng-2_3-edr_rdr-v1.0/mprv_0001/index/rveindex.tab",
    // impact 16:57 UT, 4 July 1997 (NSSDCA, https://nssdc.gsfc.nasa.gov/planetary/mesur.html); the archive's first
    // rover image, 02:18 UT on 5 July, is sol 1, so the landing sol is sol 1
    landingUtc: "1997-07-04T16:57:00Z",
    landingSol: 1,
    format: "mpf",
    // the lander from radio tracking (Folkner et al. 1997, Science 278, 1749), as the PDS Geosciences Node's Mars
    // Orbital Data Explorer lists it (planetocentric, east longitude 326.747)
    origin: { lat: 19.095, lon: -33.253 },
    credit: "NASA/JPL-Caltech (PDS Imaging Node, Mars Pathfinder rover camera index)",
    precision:
      "positions are the rover's own dead-reckoned estimates at the time of each of its images, which the team reset from lander images; good to tens of centimetres, and between images the rover is drawn in straight lines, so the distance is shorter than the roughly 100 m it drove.",
  },
];

/** The Mars 2000 sphere, m: the frame Zhurong's positions are mapped in. */
export const MARS_RADIUS_M = 3_396_190;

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
  /** Absent means sols; "hour" for an Apollo LRV (tools/traverse/apollo.ts), "day" for a Lunokhod (lunokhod.ts). */
  unit?: "sol" | "hour" | "day";
  /** The panel's note on how far the positions can be trusted, when the default for the unit does not fit. */
  precision?: string;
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
    ...(rover.precision ? { precision: rover.precision } : {}),
    points,
  };
}

/** A point east and north (m) of a site on a sphere of radius R (m), as latitude and east longitude (degrees). */
export function landingFrameToLatLon(
  east: number,
  north: number,
  lat0: number,
  lon0: number,
  R: number,
): { lat: number; lon: number } {
  const deg = 180 / Math.PI;
  // the local tangent plane is good to well under a millimetre over a few kilometres
  return { lat: lat0 + (north / R) * deg, lon: lon0 + (east / (R * Math.cos(lat0 / deg))) * deg };
}

/** The cells of one sheet of an .xlsx as rows of text (shared strings resolved), by column letter. */
function xlsxSheet(zip: Uint8Array, sheet: number): Record<string, string>[] {
  const text = (f: string): string => new TextDecoder().decode(unzipOne(zip, f));
  const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
    [...m[1]!.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join(""),
  );
  const rows: Record<string, string>[] = [];
  for (const r of text(`xl/worksheets/sheet${sheet}.xml`).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: Record<string, string> = {};
    for (const c of r[1]!.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([^<]*)<\/v>/.exec(c[3] ?? "")?.[1];
      if (v === undefined) continue;
      row[c[1]!] = /t="s"/.test(c[2]!) ? shared[Number(v)]! : v;
    }
    rows.push(row);
  }
  return rows;
}

/**
 * Zhurong's traverse from the Nature Geoscience source data (Ding et al. 2022): sheet 1 (Fig. 2a) has the rover's
 * position on each sol it stopped, east (x) and north (y) metres from the lander; sheet 4 (Fig. 2c) the mileage at each
 * end waypoint, the same stops in the same order after a first row for sol 6 on the lander. Sheet 4's second "8" is
 * sol 18, so sols are taken from sheet 1.
 */
export function parseZhurongXlsx(zip: Uint8Array, lat0: number, lon0: number): Waypoint[] {
  const num = (v: string | undefined): number => (v === undefined || v.trim() === "" ? NaN : Number(v));
  const pos = xlsxSheet(zip, 1)
    .map((r) => ({ sol: num(r.A), x: num(r.B), y: num(r.C) }))
    .filter((r) => [r.sol, r.x, r.y].every(Number.isFinite));
  const stops = xlsxSheet(zip, 4)
    .map((r) => ({ sol: num(r.A), m: num(r.B) }))
    .filter((r) => Number.isFinite(r.sol) && Number.isFinite(r.m));
  if (pos.length < 2 || stops.length !== pos.length + 1)
    throw new Error(`Zhurong: ${pos.length} positions but ${stops.length} stops (expected one more)`);
  const out: Waypoint[] = [{ sol: stops[0]!.sol, lat: lat0, lon: lon0, distM: stops[0]!.m }];
  pos.forEach((p, i) => {
    const m = stops[i + 1]!.m;
    const prev = out.at(-1)!;
    if (p.sol < prev.sol || m < prev.distM) throw new Error(`Zhurong: stop ${i + 1} goes back in sol or distance`);
    out.push({ sol: p.sol, ...landingFrameToLatLon(p.x, p.y, lat0, lon0, MARS_RADIUS_M), distM: m });
  });
  return out;
}

/** The comma-separated fields of one PDS index row, quotes and padding taken off. */
function indexFields(line: string): string[] {
  return [...line.matchAll(/\s*("[^"]*"|[^,]*)\s*(?:,|$)/g)].map((m) => m[1]!.replace(/^"|"$/g, "").trim());
}

/**
 * Sojourner's traverse from the Mars Pathfinder rover camera index (PDS Imaging Node, RVEINDEX.TAB, its .LBL for the
 * columns): per image, IMAGE_TIME (UTC, column 9), PLANET_DAY_NUMBER (the sol, 10), ROVER_POSITION_X and _Y (metres
 * north and east of the lander reference, 23 and 24). A waypoint is dated in sols since the landing instant from the
 * image's time (to 1e-4 sol, 9 s), placed on the Mars 2000 sphere from the lander, and the distance is the sum of the
 * straight steps between images. Rows at exactly 0, 0 are telemetry without a position (the rover never stood on the
 * lander's centre) and are dropped, as are rows going back in time.
 */
export function parseMpfIndex(
  text: string,
  o: { lat0: number; lon0: number; landingUtc: string; landingSol: number },
): (Waypoint & { archiveSol: number })[] {
  const landing = Date.parse(o.landingUtc);
  const out: (Waypoint & { archiveSol: number; x: number; y: number; ms: number })[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const f = indexFields(line);
    const ms = Date.parse(f[8] ?? "");
    const archiveSol = Number(f[9]);
    const x = Number(f[22]);
    const y = Number(f[23]);
    if (f.length < 24 || ![ms, archiveSol, x, y].every(Number.isFinite)) throw new Error(`MPF index: bad row: ${line}`);
    if (x === 0 && y === 0) continue;
    const prev = out.at(-1);
    if (prev && ms < prev.ms) continue;
    const distM = prev ? prev.distM + Math.hypot(x - prev.x, y - prev.y) : 0;
    const sol = Number((o.landingSol + (ms - landing) / 1000 / SOL_SECONDS).toFixed(4));
    out.push({ sol, ...landingFrameToLatLon(y, x, o.lat0, o.lon0, MARS_RADIUS_M), distM, archiveSol, x, y, ms });
  }
  if (out.length < 2) throw new Error(`MPF index: only ${out.length} usable rows`);
  return out.map(({ sol, lat, lon, distM, archiveSol }) => ({ sol, lat, lon, distM, archiveSol }));
}
