// T-103 (VN-EXT-008): reads the IAU/USGS Gazetteer of Planetary Nomenclature centre-point downloads: a zip holding a
// shapefile, of which only the dBASE table (.dbf, UTF-8) is needed. Pure apart from node:zlib; no shapefile library.

import { inflateRawSync } from "node:zlib";
import type { NamesFile, SurfaceFeature } from "../../src/core/names/surface.ts";

/** The bytes of the one file in a zip whose name ends with `suffix` (stored or deflated). */
export function unzipOne(zip: Uint8Array, suffix: string): Uint8Array {
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = zip.length - 22;
  while (end >= 0 && dv.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("zip: bad central directory");
    const method = dv.getUint16(p + 10, true);
    const size = dv.getUint32(p + 20, true);
    const full = dv.getUint32(p + 24, true);
    const n = dv.getUint16(p + 28, true);
    const at = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + n));
    p += 46 + n + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
    if (!name.endsWith(suffix)) continue;
    const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true);
    const raw = zip.subarray(start, start + size);
    const out = method === 0 ? raw : method === 8 ? new Uint8Array(inflateRawSync(raw)) : null;
    if (!out) throw new Error(`zip: ${name} uses method ${method}`);
    if (out.length !== full) throw new Error(`zip: ${name} is ${out.length} bytes, expected ${full}`);
    return out;
  }
  throw new Error(`zip: no ${suffix}`);
}

/** The rows of a dBASE III table as text fields, trimmed; deleted rows left out. */
export function parseDbf(b: Uint8Array): Record<string, string>[] {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const count = dv.getUint32(4, true);
  const header = dv.getUint16(8, true);
  const size = dv.getUint16(10, true);
  const text = new TextDecoder();
  const fields: { name: string; length: number }[] = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) {
    const raw = b.subarray(o, o + 11);
    const z = raw.indexOf(0);
    fields.push({ name: text.decode(z < 0 ? raw : raw.subarray(0, z)), length: b[o + 16]! });
  }
  if (header + count * size > b.length) throw new Error("dbf: shorter than its header says");
  const rows: Record<string, string>[] = [];
  for (let k = 0; k < count; k++) {
    let p = header + k * size;
    if (b[p] === 0x2a) continue;
    p++;
    const row: Record<string, string> = {};
    for (const f of fields) {
      row[f.name] = text.decode(b.subarray(p, p + f.length)).trim();
      p += f.length;
    }
    rows.push(row);
  }
  return rows;
}

/** Feature codes left out: lettered satellite craters (Tycho A) and albedo features (no edges to point at). */
const LEFT_OUT = new Set(["SF", "AL"]);
/** Landing sites (Statio Tranquillitatis): metres across, but shown like small craters. */
const SITES = new Set(["ST"]);

/**
 * The features to ship: adopted by the IAU, with a diameter, largest first (ties by name). Longitudes are east
 * positive, -180..180; the gazetteer's centre longitudes are 0..360 east and its latitudes planetocentric.
 */
export function selectFeatures(rows: readonly Record<string, string>[]): SurfaceFeature[] {
  const out: SurfaceFeature[] = [];
  for (const r of rows) {
    const site = SITES.has(r.code!);
    const diameter = Number(r.diameter);
    const lon = Number(r.center_lon);
    const lat = Number(r.center_lat);
    if (r.approval !== "Adopted by IAU" || LEFT_OUT.has(r.code!)) continue;
    if (!r.name || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90) continue;
    if (!(diameter > 0) && !site) continue;
    const east = lon > 180 ? lon - 360 : lon;
    out.push([r.name, Number(lat.toFixed(3)), Number(east.toFixed(3)), Number(diameter.toPrecision(4)), site ? 1 : 0]);
  }
  return out.sort((a, b) => b[3] - a[3] || (a[0] < b[0] ? -1 : 1));
}

/** One feature per line, so a change in the gazetteer reads as a small diff. */
export function namesText(f: NamesFile): string {
  const { features, ...head } = f;
  const h = JSON.stringify(head).slice(0, -1);
  return `${h},"features":[\n${features.map((x) => JSON.stringify(x)).join(",\n")}\n]}\n`;
}
