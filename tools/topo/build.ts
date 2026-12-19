// T-111 (VN-SCN-006, VN-DOC-002): builds public/topo (2048x1024 colour-coded shaded relief, equirectangular, -180..180)
// and data/topo.json from public elevation grids. Sources are downloaded one at a time into .cache/topo and read row by
// row; each grid is checked against known places (ANCHORS) before anything is written. The JPEGs are encoded by the
// Playwright Chromium the e2e suite uses, so no image library is needed:
//   npm run topo [-- --offline] [--only=499]
// --check verifies public/topo against data/topo.json with no network.

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { BODIES, type BodyId } from "../../src/core/constants.ts";
import { stableStringify } from "../ephem/main.ts";
import { verify, type TextureEntry } from "../textures/fetch.ts";
import { elevationAt, readDods, readTiff, Reducer, relief, type Grid, type Stop } from "./grid.ts";

export const WIDTH = 2048;
export const HEIGHT = 1024;
const QUALITY = 0.82;
const USER_AGENT = "vastness-topo-fetch (+https://github.com/YankeesSam/vastness)";

type Format =
  | { kind: "raw"; width: number; height: number; big: boolean; scale: number; west: 0 | -180 }
  | { kind: "tiff"; nodata: number; scale: number; west: 0 | -180 }
  | { kind: "dods"; width: number; height: number; west: -180; northFirst: boolean };

interface Source {
  id: BodyId;
  name: string;
  url: string;
  ext: string;
  format: Format;
  ramp: Stop[];
  exaggeration: number;
  /** What heights are measured from, for the legend. */
  datum: string;
  credit: string;
  /** Known places: latitude, east longitude, least and greatest elevation expected (m). */
  anchors: [what: string, lat: number, lon: number, min: number, max: number][];
}

/** Low to high: deep blue, teal, green, yellow, red-brown, white, spread over [lo, hi]. */
const spread = (lo: number, hi: number): Stop[] =>
  (
    [
      [0, 40, 40, 120],
      [0.18, 40, 110, 170],
      [0.34, 60, 165, 140],
      [0.5, 150, 190, 100],
      [0.64, 225, 190, 95],
      [0.8, 185, 95, 60],
      [0.92, 170, 140, 130],
      [1, 250, 248, 245],
    ] as const
  ).map(([f, r, g, b]) => [Math.round(lo + f * (hi - lo)), r, g, b]);

const EARTH: Stop[] = [
  [-10_000, 10, 20, 70],
  [-5000, 30, 70, 140],
  [-200, 90, 150, 200],
  [-1, 170, 215, 235],
  [0, 70, 125, 70],
  [500, 130, 160, 80],
  [1500, 200, 180, 110],
  [3000, 150, 105, 75],
  [4500, 180, 165, 160],
  [6000, 250, 250, 250],
];

const PDS = "https://pds-geosciences.wustl.edu";
const USGS = "https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic";
const ETOPO =
  "https://www.ngdc.noaa.gov/thredds/dodsC/global/ETOPO2022/60s/60s_surface_elev_netcdf/ETOPO_2022_v1_60s_N90W180_surface.nc";

export const SOURCES: Source[] = [
  {
    id: 199,
    name: "Mercury",
    url: `${USGS}/Mercury_Messenger_USGS_DEM_Global_665m_v2.tif`,
    ext: "tif",
    // GeoTIFF: centre longitude 180, GDAL SCALE 0.5
    format: { kind: "tiff", nodata: -32768, scale: 0.5, west: 0 },
    ramp: spread(-4500, 4000),
    exaggeration: 8,
    datum: "a sphere of 2439.4 km",
    credit: "Mercury topography: MESSENGER global DEM, USGS Astrogeology (Becker et al. 2016), NASA/JHUAPL/ASU",
    // Rachmaninoff holds Mercury's lowest ground (Becker et al. 2016)
    anchors: [["Rachmaninoff basin", 27.6, 57.4, -5600, -3000]],
  },
  {
    id: 299,
    name: "Venus",
    url: `${USGS}/Venus_Magellan_Topography_Global_4641m_v02.tif`,
    ext: "tif",
    format: { kind: "tiff", nodata: -32768, scale: 1, west: -180 },
    ramp: spread(-2000, 6000),
    exaggeration: 10,
    datum: "a sphere of 6051 km",
    credit: "Venus topography: Magellan GTDR (Ford and Pettengill 1992), NASA/JPL/MIT, USGS Astrogeology",
    anchors: [
      ["Maxwell Montes", 65.2, 3.3, 7000, 12_000],
      ["Diana Chasma", -15, 155, -3000, 1500],
    ],
  },
  {
    id: 301,
    name: "Moon",
    url: `${PDS}/lro/lro-l-lola-3-rdr-v1/lrolol_1xxx/data/lola_gdr/cylindrical/img/ldem_16.img`,
    ext: "img",
    format: { kind: "raw", width: 5760, height: 2880, big: false, scale: 0.5, west: 0 },
    ramp: spread(-7000, 7500),
    exaggeration: 6,
    datum: "a sphere of 1737.4 km",
    credit: "Moon topography: LRO LOLA LDEM_16, NASA/GSFC, PDS Geosciences Node",
    anchors: [
      ["highest ground", 5.4, -158.6, 8500, 10_900],
      ["Antoniadi", -70, -172, -9200, -4000],
    ],
  },
  {
    id: 399,
    name: "Earth",
    url: `${ETOPO}.dods?z[0:5:10799][0:5:21599]`,
    ext: "dods",
    format: { kind: "dods", width: 4320, height: 2160, west: -180, northFirst: false },
    ramp: EARTH,
    exaggeration: 12,
    datum: "sea level",
    credit:
      "Earth topography: ETOPO 2022 (NOAA National Centers for Environmental Information, doi:10.25921/fd45-gt74)",
    anchors: [
      ["Tibet", 33, 88, 4000, 6000],
      ["Mariana Trench", 11.35, 142.2, -11_000, -6000],
      ["South Pole", -89.9, 0, 2000, 3500],
    ],
  },
  {
    id: 499,
    name: "Mars",
    url: `${PDS}/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg016/megt90n000eb.img`,
    ext: "img",
    format: { kind: "raw", width: 5760, height: 2880, big: true, scale: 1, west: 0 },
    ramp: spread(-8000, 12_000),
    exaggeration: 8,
    datum: "the areoid",
    credit: "Mars topography: MGS MOLA MEGDR, NASA/GSFC, PDS Geosciences Node",
    anchors: [
      ["Olympus Mons", 18.4, -134, 18_000, 21_300],
      ["Hellas", -42.4, 70.5, -8300, -5500],
    ],
  },
];

export interface TopoEntry extends TextureEntry {
  credit: string;
  datum: string;
  retrieved: string;
  /** Lowest and highest reduced cell, m. */
  min: number;
  max: number;
  /** Ramp stops: metres, then the colour as #rrggbb. */
  ramp: [number, string][];
}

export interface TopoManifest {
  projection: string;
  bodies: Record<string, TopoEntry>;
}

/** Downloads `s.url` once into `file` (with a .meta.json of its retrieval date); returns that date. */
export async function download(
  s: { name: string; url: string },
  file: string,
  offline: boolean,
  userAgent = USER_AGENT,
): Promise<string> {
  const meta = `${file}.meta.json`;
  if (!existsSync(file)) {
    if (offline) throw new Error(`${s.name}: offline and not cached`);
    const res = await fetch(s.url, { headers: { "User-Agent": userAgent }, signal: AbortSignal.timeout(1_200_000) });
    if (res.status !== 200 || !res.body) throw new Error(`${s.name}: HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${file}.tmp`));
    const date = new Date(res.headers.get("date") ?? Date.now()).toISOString().slice(0, 10);
    writeFileSync(meta, JSON.stringify({ url: s.url, retrieved: date }));
    renameSync(`${file}.tmp`, file);
  }
  return (JSON.parse(readFileSync(meta, "utf8")) as { retrieved: string }).retrieved;
}

function readGrid(s: Source, file: string): Grid {
  const f = s.format;
  if (f.kind === "dods") {
    const z = readDods(new Uint8Array(readFileSync(file)), "z", f.height, f.width);
    const r = new Reducer(f.width, f.height, WIDTH, HEIGHT, null);
    for (let j = 0; j < f.height; j++) {
      const k = f.northFirst ? j : f.height - 1 - j;
      r.add(z.subarray(k * f.width, (k + 1) * f.width));
    }
    return r.finish(f.west);
  }
  const fd = openSync(file, "r");
  const read = (at: number, n: number): Uint8Array => {
    const b = new Uint8Array(n);
    if (readSync(fd, b, 0, n, at) !== n) throw new Error(`${s.name}: file too short`);
    return b;
  };
  const info = f.kind === "tiff" ? readTiff(read) : { width: f.width, height: f.height, offset: 0, bytes: 2 };
  if (info.bytes !== 2) throw new Error(`${s.name}: not a 16-bit grid`);
  const r = new Reducer(info.width, info.height, WIDTH, HEIGHT, f.kind === "tiff" ? f.nodata : null);
  const row = new Float64Array(info.width);
  for (let j = 0; j < info.height; j++) {
    const b = read(info.offset + 2 * j * info.width, 2 * info.width);
    const dv = new DataView(b.buffer);
    for (let i = 0; i < info.width; i++) row[i] = dv.getInt16(2 * i, f.kind === "tiff" || !f.big);
    r.add(row);
  }
  return r.finish(f.west, f.scale);
}

/** An RGB image as PNG, for handing to the browser. */
export function png(rgb: Uint8Array, w: number, h: number): Buffer {
  const raw = Buffer.alloc(h * (1 + 3 * w));
  for (let j = 0; j < h; j++) raw.set(rgb.subarray(3 * w * j, 3 * w * (j + 1)), j * (1 + 3 * w) + 1);
  const chunk = (type: string, data: Buffer): Buffer => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, "latin1");
    data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)) >>> 0, 8 + data.length);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const manifestPath = path("data/topo.json");
  const old: TopoManifest | null = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, "utf8")) as TopoManifest)
    : null;
  if (process.argv.includes("--check")) {
    const problems = Object.values(old!.bodies).flatMap((e) => verify(e, readFileSync(path(`public/topo/${e.file}`))));
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    return;
  }
  const only = process.argv
    .find((a) => a.startsWith("--only="))
    ?.slice(7)
    .split(",")
    .map(Number);
  mkdirSync(path(".cache/topo"), { recursive: true });
  mkdirSync(path("public/topo"), { recursive: true });
  const bodies: Record<string, TopoEntry> = { ...old?.bodies };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const s of SOURCES) {
      if (only && !only.includes(s.id)) continue;
      const cached = path(`.cache/topo/${s.id}.${s.ext}`);
      const retrieved = await download(s, cached, process.argv.includes("--offline"));
      const g = readGrid(s, cached);
      for (const [what, lat, lon, min, max] of s.anchors) {
        const m = elevationAt(g, lat, lon);
        console.log(`${s.name}: ${what} ${m.toFixed(0)} m`);
        if (!(m >= min && m <= max)) throw new Error(`${s.name}: ${what} is ${m} m, expected ${min}..${max}`);
      }
      let min = Infinity;
      let max = -Infinity;
      for (const v of g.data) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const image = png(relief(g, s.ramp, BODIES[s.id].radiusKm, s.exaggeration), WIDTH, HEIGHT);
      const jpeg = await page.evaluate(
        async ([data, q]) => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d")!.drawImage(img, 0, 0);
          return c.toDataURL("image/jpeg", q as number).split(",")[1]!;
        },
        [image.toString("base64"), QUALITY] as const,
      );
      const bytes = Buffer.from(jpeg, "base64");
      const file = `${s.name.toLowerCase()}.jpg`;
      writeFileSync(path(`public/topo/${file}`), bytes);
      bodies[s.id] = {
        file,
        url: s.url,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        width: WIDTH,
        height: HEIGHT,
        credit: s.credit,
        datum: s.datum,
        retrieved,
        min: Math.round(min),
        max: Math.round(max),
        ramp: s.ramp.map(([m, r, gr, b]) => [m, `#${[r, gr, b].map((x) => x.toString(16).padStart(2, "0")).join("")}`]),
      };
      console.log(`${s.name}: ${min.toFixed(0)}..${max.toFixed(0)} m, ${bytes.length} bytes`);
    }
  } finally {
    await browser.close();
  }
  const manifest: TopoManifest = {
    projection: "equirectangular, planetocentric latitude, longitude -180 to 180 east, north up",
    bodies,
  };
  writeFileSync(manifestPath, stableStringify(manifest));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
