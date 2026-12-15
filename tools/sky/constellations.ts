// T-254 (VN-SCN-017): builds public/stars/constellations.json from d3-celestial's constellation data (Olaf Frohn,
// https://github.com/ofrohn/d3-celestial, BSD 3-Clause): constellations.json (names and label places, from the IAU's
// constellation pages), constellations.lines.json (the line figures) and constellations.bounds.json (Davenhall and
// Leggett 1989, VizieR VI/49, J2000). The three files are downloaded once into .cache/constellations. Every line
// figure vertex is checked to sit on a Bright Star Catalogue star (public/stars.bin), which pins the frame (J2000
// right ascension; d3-celestial gives it as a longitude in -180..180):
//   npm run constellations [-- --offline]

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { equatorialFromEcliptic } from "../../src/core/frames.ts";
import {
  validateConstellations,
  type Constellation,
  type ConstellationFile,
} from "../../src/core/sky/constellations.ts";
import { decodeStars, STAR_STRIDE } from "../../src/core/sky/stars.ts";
import { download } from "../topo/build.ts";

const BASE = "https://raw.githubusercontent.com/ofrohn/d3-celestial/master/data/";
export const FILES = ["constellations.json", "constellations.lines.json", "constellations.bounds.json"] as const;
export const SOURCE =
  "d3-celestial (Olaf Frohn, https://github.com/ofrohn/d3-celestial): names, label places and line figures; boundaries from Davenhall and Leggett 1989 (VizieR VI/49), J2000";
export const LICENCE = "BSD 3-Clause, Copyright (c) 2015, Olaf Frohn; the IAU boundaries are public domain";
/** A line figure vertex must lie within this of a catalogue star, degrees. */
export const MAX_STAR_OFFSET_DEG = 0.05;

interface Feature {
  id: string;
  properties: { name?: string };
  geometry: { type: string; coordinates: unknown };
}
interface Collection {
  features: Feature[];
}

const round = (x: number): number => Math.round(x * 1e4) / 1e4;
const ra = (lon: number): number => round((((lon % 360) + 360) % 360) % 360) % 360;

function flat(points: number[][]): number[] {
  return points.flatMap(([lon, lat]) => [ra(lon!), round(lat!)]);
}

/** Drops the closing vertex of a GeoJSON ring (it repeats the first). */
function openRing(points: number[][]): number[][] {
  const a = points[0]!;
  const b = points[points.length - 1]!;
  return a[0] === b[0] && a[1] === b[1] ? points.slice(0, -1) : points;
}

/** The three d3-celestial collections to the shipped form, sorted by abbreviation. */
export function parseD3(
  names: Collection,
  lines: Collection,
  bounds: Collection,
  retrieved: string,
): ConstellationFile {
  const byId = new Map<string, Constellation>();
  for (const f of names.features) {
    if (f.geometry.type !== "Point") throw new Error(`${f.id}: label is not a point`);
    const [lon, lat] = f.geometry.coordinates as [number, number];
    byId.set(f.id, { id: f.id, name: f.properties.name ?? f.id, label: [ra(lon), round(lat)], lines: [], bounds: [] });
  }
  const get = (id: string): Constellation => {
    const c = byId.get(id);
    if (!c) throw new Error(`${id}: in the lines or bounds but not in the names`);
    return c;
  };
  for (const f of lines.features) {
    if (f.geometry.type !== "MultiLineString") throw new Error(`${f.id}: lines are not a MultiLineString`);
    get(f.id).lines.push(...(f.geometry.coordinates as number[][][]).map(flat));
  }
  for (const f of bounds.features) {
    const polys =
      f.geometry.type === "Polygon"
        ? [f.geometry.coordinates as number[][][]]
        : f.geometry.type === "MultiPolygon"
          ? (f.geometry.coordinates as number[][][][])
          : null;
    if (!polys) throw new Error(`${f.id}: bounds are not a polygon`);
    for (const p of polys) get(f.id).bounds.push(flat(openRing(p[0]!)));
  }
  const constellations = [...byId.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return validateConstellations({ source: SOURCE, licence: LICENCE, retrieved, constellations });
}

/** The largest distance (degrees) from any line figure vertex to the nearest star of the set, and where. */
export function worstVertex(
  file: ConstellationFile,
  stars: { ra: number; dec: number }[],
): { id: string; ra: number; dec: number; deg: number } {
  const DEG = Math.PI / 180;
  const unit = (r: number, d: number) => [
    Math.cos(d * DEG) * Math.cos(r * DEG),
    Math.cos(d * DEG) * Math.sin(r * DEG),
    Math.sin(d * DEG),
  ];
  const su = stars.map((s) => unit(s.ra, s.dec));
  let worst = { id: "", ra: 0, dec: 0, deg: 0 };
  for (const c of file.constellations)
    for (const l of c.lines)
      for (let i = 0; i < l.length; i += 2) {
        const u = unit(l[i]!, l[i + 1]!);
        let best = -1;
        for (const s of su) best = Math.max(best, u[0]! * s[0]! + u[1]! * s[1]! + u[2]! * s[2]!);
        const deg = Math.acos(Math.min(1, best)) / DEG;
        if (deg > worst.deg) worst = { id: c.id, ra: l[i]!, dec: l[i + 1]!, deg };
      }
  return worst;
}

/** Compact and deterministic: sorted keys, one constellation per line, LF. */
export function serialise(f: ConstellationFile): string {
  const one = (c: Constellation) =>
    JSON.stringify({ bounds: c.bounds, id: c.id, label: c.label, lines: c.lines, name: c.name });
  return [
    "{",
    '"constellations": [',
    f.constellations.map(one).join(",\n"),
    "],",
    `"licence": ${JSON.stringify(f.licence)},`,
    `"retrieved": ${JSON.stringify(f.retrieved)},`,
    `"source": ${JSON.stringify(f.source)}`,
    "}",
    "",
  ].join("\n");
}

const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));

function catalogueStars(): { ra: number; dec: number }[] {
  const buf = readFileSync(path("public/stars.bin"));
  const set = decodeStars(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const eq = new Float64Array(3);
  const out: { ra: number; dec: number }[] = [];
  for (let k = 0; k < set.count; k++) {
    equatorialFromEcliptic(set.data.subarray(STAR_STRIDE * k, STAR_STRIDE * k + 3), eq);
    out.push({
      ra: ((Math.atan2(eq[1]!, eq[0]!) * 180) / Math.PI + 360) % 360,
      dec: (Math.asin(Math.max(-1, Math.min(1, eq[2]!))) * 180) / Math.PI,
    });
  }
  return out;
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  mkdirSync(path(".cache/constellations"), { recursive: true });
  const got: Collection[] = [];
  let retrieved = "";
  for (const name of FILES) {
    const file = path(`.cache/constellations/${name}`);
    retrieved = await download({ name, url: BASE + name }, file, offline);
    got.push(JSON.parse(readFileSync(file, "utf8")) as Collection);
  }
  const out = parseD3(got[0]!, got[1]!, got[2]!, retrieved);
  const worst = worstVertex(out, catalogueStars());
  if (worst.deg > MAX_STAR_OFFSET_DEG)
    throw new Error(
      `${worst.id}: line vertex at ${worst.ra}, ${worst.dec} is ${worst.deg.toFixed(3)} deg from any catalogue star`,
    );
  mkdirSync(path("public/stars"), { recursive: true });
  writeFileSync(path("public/stars/constellations.json"), serialise(out));
  const nb = out.constellations.reduce((n, c) => n + c.bounds.length, 0);
  const nl = out.constellations.reduce((n, c) => n + c.lines.length, 0);
  console.log(
    `constellations: ${out.constellations.length} constellations, ${nb} boundary polygons, ${nl} line strings; worst vertex ${worst.deg.toFixed(4)} deg from a star (${worst.id})`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
