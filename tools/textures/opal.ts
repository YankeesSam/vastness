// T-266 (VN-EXT-037): the outer planets as they looked each year, from Hubble's Outer Planet Atmospheres Legacy
// (OPAL, PI A. Simon, MAST HLSP doi:10.17909/T9G593, CC BY 4.0). For each of Jupiter, Saturn, Uranus and Neptune and
// each year OPAL observed it, the first rotation's colour global map (an uncompressed RGB TIFF) is reprojected to our
// equirectangular layout and written as public/textures/opal/<planet>-<year>.jpg, listed in data/opal.json:
//   npm run opal [-- --offline]
// The maps' layout changes between years (Uranus's longitude runs the other way from 2021, Neptune 2015 starts at
// 180 W), so each map's own readme is read for its longitude, latitude kind, radii and date; a readme that says
// anything else stops the build. Pixels OPAL did not image are filled from the planet's base map
// (public/textures/<planet>.jpg), tinted to the OPAL map's median and feathered into it (D-045).

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { download, png } from "../topo/build.ts";

export const ROOT = "https://archive.stsci.edu/hlsps/opal";
export const PLANETS = { jupiter: 599, saturn: 699, uranus: 799, neptune: 899 } as const;
export type Planet = keyof typeof PLANETS;
const QUALITY = 0.88;

export interface OpalFile {
  planet: Planet;
  /** e.g. "2015a": year of the cycle's name and the rotation letter. */
  rotation: string;
  /** Path below ROOT, e.g. cycle22/jupiter/hlsp_..._globalmap.tif. */
  path: string;
}

const COLOUR =
  /^(cycle\d+\/([a-z]+)\/)hlsp_opal_hst_wfc3-uvis_([a-z]+)-(\d{4}[a-z])_f[0-9a-z]+-f[0-9a-z]+-f[0-9a-z]+_v\d+_globalmap\.tif$/;

/** The colour (three-filter) full-size global maps in a listing of paths below ROOT, by planet and rotation. */
export function colourMaps(paths: readonly string[]): OpalFile[] {
  const out: OpalFile[] = [];
  for (const p of paths) {
    const m = COLOUR.exec(p);
    if (!m || m[2] !== m[3] || !(m[3]! in PLANETS)) continue;
    // Jupiter and Saturn's colour maps are F631N, F502N, F395N; some years add a false-colour F658N, F467M, F395N one
    if ((m[3] === "jupiter" || m[3] === "saturn") && !p.includes("_f395n-f502n-f631n_")) continue;
    out.push({ planet: m[3] as Planet, rotation: m[4]!, path: p });
  }
  return out.sort((a, b) => a.planet.localeCompare(b.planet) || a.rotation.localeCompare(b.rotation));
}

export interface Layout {
  /** First day of the observation, YYYY-MM-DD. */
  date: string;
  /** East longitude (degrees) at the map's left edge... */
  left: number;
  /** ...and the way it runs across the map: 1 increasing to the right, -1 to the left. */
  step: 1 | -1;
  /** Equatorial and polar radii (km) the images were navigated with; latitude is planetographic on them. */
  a: number;
  b: number;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A map's layout from its readme; throws on wording it does not know. */
export function parseReadme(text: string): Layout {
  const t = text.replace(/\s+/g, " ");
  const d = /acquired with WFC3\/UVIS (?:on|between) ([A-Z][a-z]+)\.? (\d{1,2}), (\d{4})/.exec(t);
  const month = d ? MONTHS.indexOf(d[1]!.slice(0, 3).toLowerCase()) : -1;
  if (!d || month < 0) throw new Error("readme: no observation date");
  const date = `${d[3]}-${String(month + 1).padStart(2, "0")}-${d[2]!.padStart(2, "0")}`;
  const r = /equatorial and polar radii of ([\d.]+) and ([\d.]+) km/.exec(t);
  if (!r) throw new Error("readme: no radii");
  if (!/deg planetographic latitude/.test(t)) throw new Error("readme: latitude not planetographic");
  let left: number;
  let step: 1 | -1;
  let m: RegExpExecArray | null;
  if ((m = /left edge = (\d+) (?:deg|System III) W\. longitude, decreasing to the right/.exec(t))) {
    left = -Number(m[1]); // west longitude decreasing to the right is east longitude increasing
    step = 1;
  } else if ((m = /left edge = (\d+) deg E\. longitude, increasing to the right/.exec(t))) {
    left = Number(m[1]);
    step = 1;
  } else if ((m = /right edge = (\d+) deg E\. longitude, increasing to the left/.exec(t))) {
    left = Number(m[1]) + 360;
    step = -1;
  } else throw new Error("readme: longitude layout not known");
  return { date, left: (((left % 360) + 360) % 360) as number, step, a: Number(r[1]), b: Number(r[2]) };
}

export interface Rgb {
  width: number;
  height: number;
  /** RGB, rows from the north. */
  data: Uint8Array;
}

/**
 * An uncompressed 8-bit RGB TIFF, chunky or planar, with or without alpha, or a palette image (OPAL has all of these);
 * throws if it is anything else or cut short.
 */
export function readRgbTiff(buf: Uint8Array): Rgb {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 8) throw new Error("not a TIFF");
  const order = dv.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) throw new Error("not a TIFF");
  const le = order === 0x4949;
  const u16 = (at: number): number => dv.getUint16(at, le);
  const u32 = (at: number): number => dv.getUint32(at, le);
  if (u16(2) !== 42) throw new Error("not a TIFF");
  const ifd = u32(4);
  const tags = new Map<number, { type: number; count: number; at: number }>();
  for (let i = 0; i < u16(ifd); i++) {
    const at = ifd + 2 + 12 * i;
    tags.set(u16(at), { type: u16(at + 2), count: u32(at + 4), at: at + 8 });
  }
  const values = (tag: number, fallback?: number): number[] => {
    const t = tags.get(tag);
    if (!t) {
      if (fallback === undefined) throw new Error(`TIFF tag ${tag} missing`);
      return [fallback];
    }
    const size = t.type === 3 ? 2 : 4;
    const base = t.count * size > 4 ? u32(t.at) : t.at;
    return Array.from({ length: t.count }, (_, k) => (size === 2 ? u16(base + 2 * k) : u32(base + 4 * k)));
  };
  const width = values(256)[0]!;
  const height = values(257)[0]!;
  const bits = values(258);
  const planar = values(284, 1)[0]!;
  const spp = values(277, 1)[0]!;
  const photometric = values(262)[0]!;
  // RGB, RGB with alpha (Jupiter 2020), or a palette (Uranus 2014)
  const palette = photometric === 3 && spp === 1;
  if (
    values(259, 1)[0] !== 1 ||
    bits.some((b) => b !== 8) ||
    ![1, 2].includes(planar) ||
    !(palette || (photometric === 2 && (spp === 3 || spp === 4)))
  )
    throw new Error("TIFF is not uncompressed 8-bit RGB");
  const rows = Math.min(values(278, height)[0]!, height);
  const offsets = values(273);
  const samples = new Uint8Array(spp * width * height);
  const perPlane = Math.ceil(height / rows);
  if (offsets.length !== (planar === 1 ? perPlane : spp * perPlane)) throw new Error("TIFF strips do not cover it");
  offsets.forEach((off, k) => {
    const strip = planar === 1 ? k : k % perPlane;
    const n = Math.min(rows, height - strip * rows) * width * (planar === 1 ? spp : 1);
    if (off + n > buf.length) throw new Error(`TIFF cut short: ${buf.length} bytes`);
    const src = buf.subarray(off, off + n);
    if (planar === 1) samples.set(src, spp * strip * rows * width);
    else {
      const band = Math.floor(k / perPlane);
      const base = strip * rows * width;
      for (let i = 0; i < n; i++) samples[spp * (base + i) + band] = src[i]!;
    }
  });
  const data = new Uint8Array(3 * width * height);
  const map = palette ? values(320) : [];
  for (let i = 0; i < width * height; i++)
    for (let c = 0; c < 3; c++) data[3 * i + c] = palette ? map[c * 256 + samples[i]!]! >> 8 : samples[spp * i + c]!;
  return { width, height, data };
}

/**
 * The map in our layout (equirectangular, east longitude -180 at the left edge, planetocentric latitude, north up),
 * `w` x `h`, sampled bilinearly (2 x 2 samples a cell). Sources cover 360 x 180 degrees, as cells (3600 x 1800) or
 * as points on the whole-degree grid (721 x 361).
 */
export function reproject(src: Rgb, l: Layout, w: number, h: number): Uint8Array {
  const pointsX = src.width % 360 === 1;
  const pointsY = src.height % 180 === 1;
  const ppdX = (src.width - (pointsX ? 1 : 0)) / 360;
  const ppdY = (src.height - (pointsY ? 1 : 0)) / 180;
  const k = (l.a / l.b) ** 2;
  const out = new Uint8Array(3 * w * h);
  const at = (x: number, y: number, c: number): number => src.data[3 * (y * src.width + x) + c]!;
  const ncols = pointsX ? src.width - 1 : src.width; // the last point column repeats the first
  const sample = (lon: number, lat: number, acc: number[]): void => {
    const g = (Math.atan(Math.tan((lat * Math.PI) / 180) * k) * 180) / Math.PI;
    const fy = (90 - g) * ppdY - (pointsY ? 0 : 0.5);
    const fx = (((((lon - l.left) * l.step) % 360) + 360) % 360) * ppdX - (pointsX ? 0 : 0.5);
    const y0 = Math.max(0, Math.min(src.height - 1, Math.floor(fy)));
    const y1 = Math.min(src.height - 1, y0 + 1);
    const ty = Math.max(0, Math.min(1, fy - y0));
    const x0f = Math.floor(fx);
    const tx = fx - x0f;
    const x0 = ((x0f % ncols) + ncols) % ncols;
    const x1 = (x0 + 1) % ncols;
    for (let c = 0; c < 3; c++) {
      const top = at(x0, y0, c) * (1 - tx) + at(x1, y0, c) * tx;
      const bot = at(x0, y1, c) * (1 - tx) + at(x1, y1, c) * tx;
      acc[c]! += top * (1 - ty) + bot * ty;
    }
  };
  const acc = [0, 0, 0];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      acc[0] = acc[1] = acc[2] = 0;
      for (let s = 0; s < 4; s++) {
        const lon = -180 + ((i + 0.25 + 0.5 * (s & 1)) / w) * 360;
        const lat = 90 - ((j + 0.25 + 0.5 * (s >> 1)) / h) * 180;
        sample(lon, lat, acc);
      }
      for (let c = 0; c < 3; c++) out[3 * (j * w + i) + c] = Math.round(acc[c]! / 4);
    }
  return out;
}

const imagedAt = (rgb: Uint8Array, i: number): boolean => rgb[3 * i]! + rgb[3 * i + 1]! + rgb[3 * i + 2]! > 6;

/**
 * Blacks out (in place) the colour fringes OPAL's colour maps carry along the edge of what was imaged, where the three
 * filters' images, taken minutes apart and seen at a grazing angle, do not line up: within `deg` degrees of an
 * unimaged pixel, a pixel whose chromaticity (r, g, b over their sum) is further than `tolerance` (summed over the
 * three) from the map's median, or that is dark against the median brightness, goes. The base map shows there instead.
 * Returns the number of pixels removed.
 */
export function trimFringes(rgb: Uint8Array, w: number, h: number, deg = 12, tolerance = 0.12): number {
  const n = w * h;
  const imaged = new Uint8Array(n);
  for (let i = 0; i < n; i++) imaged[i] = imagedAt(rgb, i) ? 1 : 0;
  // distance-limited: 1 where an unimaged pixel lies within r cells (box), by a row pass then a column pass
  const r = Math.max(1, Math.round((deg / 360) * w));
  const rowNear = new Uint8Array(n);
  for (let j = 0; j < h; j++) {
    let last = -Infinity;
    for (let i = 0; i < w; i++) {
      if (!imaged[j * w + i]) last = i;
      if (i - last <= r) rowNear[j * w + i] = 1;
    }
    last = Infinity;
    for (let i = w - 1; i >= 0; i--) {
      if (!imaged[j * w + i]) last = i;
      if (last - i <= r) rowNear[j * w + i] = 1;
    }
  }
  const near = new Uint8Array(n);
  for (let i = 0; i < w; i++) {
    let last = -Infinity;
    for (let j = 0; j < h; j++) {
      if (rowNear[j * w + i]) last = j;
      if (j - last <= r) near[j * w + i] = 1;
    }
    last = Infinity;
    for (let j = h - 1; j >= 0; j--) {
      if (rowNear[j * w + i]) last = j;
      if (last - j <= r) near[j * w + i] = 1;
    }
  }
  // the median chromaticity and brightness of the imaged pixels away from the edge
  const chroma: number[][] = [[], [], []];
  const sums: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!imaged[i] || near[i]) continue;
    const s = rgb[3 * i]! + rgb[3 * i + 1]! + rgb[3 * i + 2]!;
    sums.push(s);
    for (let c = 0; c < 3; c++) chroma[c]!.push(rgb[3 * i + c]! / s);
  }
  if (sums.length === 0) return 0;
  const median = (v: number[]): number => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  const mc = chroma.map(median);
  const ms = median(sums);
  let removed = 0;
  for (let i = 0; i < n; i++) {
    if (!imaged[i] || !near[i]) continue;
    const s = rgb[3 * i]! + rgb[3 * i + 1]! + rgb[3 * i + 2]!;
    let d = 0;
    for (let c = 0; c < 3; c++) d += Math.abs(rgb[3 * i + c]! / s - mc[c]!);
    if (d > tolerance || s < 0.5 * ms) {
      rgb.fill(0, 3 * i, 3 * i + 3);
      removed++;
    }
  }
  return removed;
}

/** Degrees over which an OPAL map fades into the base map's fill. */
export const FEATHER_DEG = 10;
/** Small holes inside the map (patches under SPOT_DEG2 square degrees) are interpolated, with this much round them. */
const SPOT_MARGIN_DEG = 1;
const SPOT_DEG2 = 60;
/** The base map is tinted to the OPAL map's median over the imaged pixels this near (degrees) to the edge. */
const TINT_DEG = 30;

/** Marks the unimaged pixels: 1 in a patch (4-connected, longitude wrapping) of under `min` pixels, 2 in a larger one. */
function holes(rgb: Uint8Array, w: number, h: number, min: number): Uint8Array {
  const seen = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || imagedAt(rgb, start)) continue;
    const patch = [start];
    seen[start] = 1;
    for (let k = 0; k < patch.length; k++) {
      const p = patch[k]!;
      const x = p % w;
      const row = p - x;
      const next = [row + ((x + 1) % w), row + ((x + w - 1) % w)];
      if (row > 0) next.push(p - w);
      if (row + w < w * h) next.push(p + w);
      for (const q of next) {
        if (seen[q] || imagedAt(rgb, q)) continue;
        seen[q] = 1;
        patch.push(q);
      }
    }
    for (const p of patch) out[p] = patch.length < min ? 1 : 2;
  }
  return out;
}

/** Degrees on the sphere (to about 8%, a chamfer transform) from each pixel to the nearest one marked `kind`. */
function distanceTo(marks: Uint8Array, kind: number, w: number, h: number): Float32Array {
  const cell = 180 / h;
  const dist = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) dist[i] = marks[i] === kind ? 0 : Infinity;
  const relax = (i: number, from: number, step: number): void => {
    if (dist[from]! + step < dist[i]!) dist[i] = dist[from]! + step;
  };
  // down then up the rows, twice each way along a row for the wrap in longitude
  for (const dir of [1, -1])
    for (let r = 0; r < h; r++) {
      const j = dir === 1 ? r : h - 1 - r;
      const row = j * w;
      const dx = (360 / w) * Math.cos(((90 - (j + 0.5) * cell) * Math.PI) / 180);
      const diagonal = Math.hypot(dx, cell);
      if (r > 0) {
        const last = row - dir * w;
        for (let i = 0; i < w; i++) {
          relax(row + i, last + i, cell);
          relax(row + i, last + ((i + 1) % w), diagonal);
          relax(row + i, last + ((i + w - 1) % w), diagonal);
        }
      }
      for (let k = 0; k < 2 * w; k++) relax(row + ((k + 1) % w), row + (k % w), dx);
      for (let k = 2 * w; k > 0; k--) relax(row + ((k - 1) % w), row + (k % w), dx);
    }
  return dist;
}

/**
 * Interpolates (in place) the pixels marked in `gap` from those around them: layer by layer from the outside in, then
 * smoothed. Pixels in `hole` (the large unimaged part) are not used.
 */
function interpolate(rgb: Uint8Array, gap: Uint8Array, hole: Uint8Array, w: number, h: number): void {
  const known = new Uint8Array(w * h);
  let todo: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (gap[i]) todo.push(i);
    else if (hole[i] !== 2) known[i] = 1;
  }
  const inside = todo;
  const values = new Map<number, number[]>();
  const mean = (p: number): number[] | null => {
    const x = p % w;
    const j = (p - x) / w;
    const sum = [0, 0, 0];
    let count = 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || j + dj < 0 || j + dj >= h) continue;
        const q = (j + dj) * w + ((x + di + w) % w);
        if (!known[q]) continue;
        const v = values.get(q);
        for (let c = 0; c < 3; c++) sum[c]! += v ? v[c]! : rgb[3 * q + c]!;
        count++;
      }
    return count ? sum.map((v) => v / count) : null;
  };
  while (todo.length) {
    const layer = todo.map((p) => [p, mean(p)] as const).filter((e) => e[1]);
    if (!layer.length) break; // nothing known around it: left to the base map
    for (const [p, v] of layer) {
      values.set(p, v!);
      known[p] = 1;
    }
    todo = todo.filter((p) => !known[p]);
  }
  for (let k = 0; k < 100; k++) for (const p of inside) if (known[p]) values.set(p, mean(p) ?? values.get(p)!);
  for (const [p, v] of values) rgb.set(v.map(Math.round), 3 * p);
}

/**
 * Fills (in place) what OPAL did not image from the planet's base map `base` (the same size and layout) and fades the
 * OPAL map into the fill over the `deg` degrees next to the edge, so that neither a jump in colour nor the ragged
 * edge shows (D-045). Each channel of the base map is shifted by the difference of the two maps' medians over the same
 * pixels, the imaged ones near the edge: OPAL's colours are contrast-enhanced, so a ratio would exaggerate the base
 * map's own features. Small holes inside the map (left by trimFringes, or a moon's shadow) are interpolated instead.
 */
export function fillUnimaged(rgb: Uint8Array, base: Uint8Array, w: number, h: number, deg = FEATHER_DEG): void {
  if (rgb.length !== 3 * w * h || base.length !== rgb.length) throw new Error("base map is not the map's size");
  const marks = holes(rgb, w, h, SPOT_DEG2 / (180 / h) ** 2);
  const edge = distanceTo(marks, 2, w, h);
  const gap = distanceTo(marks, 1, w, h).map((d, i) => (d <= SPOT_MARGIN_DEG && marks[i] !== 2 ? 1 : 0));
  interpolate(rgb, Uint8Array.from(gap), marks, w, h);
  const shift = [0, 1, 2].map((c) => {
    const ours = new Uint32Array(256);
    const theirs = new Uint32Array(256);
    for (let i = 0; i < w * h; i++) {
      // the outer half of the feather is where OPAL's colours are least sure
      if (marks[i] === 2 || edge[i]! < deg / 2 || (edge[i]! > TINT_DEG && edge[i] !== Infinity)) continue;
      ours[rgb[3 * i + c]!]!++;
      theirs[base[3 * i + c]!]!++;
    }
    return histogramMedian(ours) - histogramMedian(theirs);
  });
  for (let i = 0; i < w * h; i++) {
    const s = Math.min(1, edge[i]! / deg);
    if (s === 1) continue;
    const own = s * s * (3 - 2 * s);
    for (let c = 0; c < 3; c++) {
      const fill = Math.max(0, Math.min(255, base[3 * i + c]! + shift[c]!));
      rgb[3 * i + c] = Math.round(fill + (rgb[3 * i + c]! - fill) * own);
    }
  }
}

/** The median value of a 256-bin histogram. */
function histogramMedian(bins: Uint32Array): number {
  const half = bins.reduce((a, b) => a + b, 0) / 2;
  let sum = 0;
  for (let v = 0; v < 256; v++) if ((sum += bins[v]!) > half) return v;
  return 0;
}

/** The share of a map's pixels with any data (not black). */
export function coverage(rgb: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < rgb.length / 3; i++) if (imagedAt(rgb, i)) n++;
  return n / (rgb.length / 3);
}

export interface OpalEntry {
  /** Horizons ID. */
  id: number;
  year: number;
  /** First day of the observation. */
  date: string;
  rotation: string;
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  /** Share of the map OPAL imaged; the rest is the tinted base map. */
  coverage: number;
}

export interface OpalManifest {
  source: string;
  licence: string;
  credit: string;
  acknowledgement: string;
  retrieved: string;
  projection: string;
  built: string;
  maps: OpalEntry[];
}

/** Output size: 2048 x 1024 from the large Jupiter and Saturn maps, 1024 x 512 from the 721-point ones. */
export function outputSize(src: { width: number }): [number, number] {
  return src.width >= 1800 ? [2048, 1024] : [1024, 512];
}

/** `f`, tried again after 10 and 60 s when MAST drops the connection or is busy (503). */
async function retry<T>(f: () => Promise<T>): Promise<T> {
  for (const wait of [10_000, 60_000]) {
    try {
      return await f();
    } catch {
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  return f();
}

/** Lists a directory of ROOT (Apache index) as paths below ROOT. */
async function list(dir: string): Promise<string[]> {
  const res = await retry(async () => {
    const r = await fetch(`${ROOT}/${dir}`, { headers: { "User-Agent": USER_AGENT } });
    if (r.status >= 500) throw new Error(`${dir}: HTTP ${r.status}`);
    return r;
  });
  if (res.status === 404) return []; // a planet not observed that cycle
  if (!res.ok) throw new Error(`${dir}: HTTP ${res.status}`);
  const html = await res.text();
  return [...html.matchAll(/href="([^"/?][^"]*)"/g)].map((m) => `${dir}${m[1]}`);
}

// MAST drops requests whose User-Agent holds a URL
const USER_AGENT = "vastness-opal-fetch";
const pause = (): Promise<void> => new Promise((r) => setTimeout(r, 1000));

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const offline = process.argv.includes("--offline");
  mkdirSync(path(".cache/opal"), { recursive: true });
  mkdirSync(path("public/textures/opal"), { recursive: true });
  const listing = path(".cache/opal/listing.json");
  let paths: string[];
  if (offline) paths = JSON.parse(readFileSync(listing, "utf8")) as string[];
  else {
    paths = [];
    for (const top of await list("")) {
      if (!/^cycle\d+\/$/.test(top)) continue;
      for (const planet of Object.keys(PLANETS)) {
        await pause();
        paths.push(...(await list(`${top}${planet}/`)));
      }
    }
    writeFileSync(listing, JSON.stringify(paths.sort()));
  }
  const readmes = paths.filter((p) => p.endsWith("_readme.txt"));
  const byYear = new Map<string, OpalFile[]>();
  for (const f of colourMaps(paths)) {
    const key = `${f.planet}-${f.rotation.slice(0, 4)}-${f.path.split("/")[0]}`;
    byYear.set(key, [...(byYear.get(key) ?? []), f]);
  }
  const browser = await chromium.launch();
  const maps: OpalEntry[] = [];
  let retrieved = "";
  try {
    const page = await browser.newPage();
    const bases = new Map<string, Uint8Array>();
    const baseMap = async (planet: Planet, w: number, h: number): Promise<Uint8Array> => {
      const key = `${planet} ${w}`;
      let rgb = bases.get(key);
      if (!rgb) {
        const data = readFileSync(path(`public/textures/${planet}.jpg`)).toString("base64");
        const pixels = await page.evaluate(
          async ([data, w, h]) => {
            const img = new Image();
            img.src = `data:image/jpeg;base64,${data}`;
            await img.decode();
            const c = document.createElement("canvas");
            c.width = w;
            c.height = h;
            const g = c.getContext("2d")!;
            g.imageSmoothingQuality = "high";
            g.drawImage(img, 0, 0, w, h);
            const rgba = g.getImageData(0, 0, w, h).data;
            let s = "";
            for (let i = 0; i < rgba.length; i += 4) s += String.fromCharCode(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
            return btoa(s);
          },
          [data, w, h] as const,
        );
        rgb = new Uint8Array(Buffer.from(pixels, "base64"));
        bases.set(key, rgb);
      }
      return rgb;
    };
    for (const files of byYear.values()) {
      for (const f of files) {
        const dir = f.path.slice(0, f.path.lastIndexOf("/") + 1);
        // the readme of this rotation's year in the same directory (Jupiter cycle 31 holds "jupiter-2024-2")
        const readme = readmes.filter((p) => p.startsWith(dir));
        const mine = readme.find((p) => p.includes(`${f.planet}-${f.rotation}_`)) ?? readme[0];
        if (!mine) throw new Error(`${f.path}: no readme`);
        const cacheName = (p: string): string => path(`.cache/opal/${p.replaceAll("/", "_")}`);
        if (!offline) await pause();
        await retry(() => download({ name: mine, url: `${ROOT}/${mine}` }, cacheName(mine), offline, USER_AGENT));
        const layout = parseReadme(readFileSync(cacheName(mine), "utf8"));
        if (!offline) await pause();
        const got = await retry(() =>
          download({ name: f.path, url: `${ROOT}/${f.path}` }, cacheName(f.path), offline, USER_AGENT),
        );
        retrieved = got > retrieved ? got : retrieved;
        let src: Rgb;
        try {
          src = readRgbTiff(new Uint8Array(readFileSync(cacheName(f.path))));
        } catch (e) {
          console.warn(`${f.path}: ${(e as Error).message}; next rotation`);
          continue;
        }
        const [w, h] = outputSize(src);
        const rgb = reproject(src, layout, w, h);
        // Neptune is the smallest disc: its fringes reach furthest in
        trimFringes(rgb, w, h, f.planet === "neptune" ? 20 : undefined);
        const cov = coverage(rgb);
        if (cov < 0.2) {
          console.warn(`${f.path}: only ${(cov * 100).toFixed(0)}% imaged; next rotation`);
          continue;
        }
        const year = Number(layout.date.slice(0, 4));
        const id = PLANETS[f.planet];
        if (maps.some((m) => m.id === id && m.year === year)) break; // e.g. Neptune 2025 from cycles 31 and 32
        fillUnimaged(rgb, await baseMap(f.planet, w, h), w, h);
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
          [png(rgb, w, h).toString("base64"), QUALITY] as const,
        );
        const bytes = Buffer.from(jpeg, "base64");
        const file = `opal/${f.planet}-${year}.jpg`;
        writeFileSync(path(`public/textures/${file}`), bytes);
        maps.push({
          id,
          year,
          date: layout.date,
          rotation: f.rotation,
          file,
          url: `${ROOT}/${f.path}`,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          bytes: bytes.length,
          width: w,
          height: h,
          coverage: Math.round(cov * 1000) / 1000,
        });
        console.log(`${file}: ${f.rotation} of ${layout.date}, ${bytes.length} bytes, ${(cov * 100).toFixed(0)}%`);
        break;
      }
    }
  } finally {
    await browser.close();
  }
  maps.sort((a, b) => a.id - b.id || a.year - b.year);
  const manifest: OpalManifest = {
    source:
      "Outer Planet Atmospheres Legacy (OPAL, PI A. Simon, HST programmes GO13937 and successors), MAST High Level Science Product, https://archive.stsci.edu/hlsp/opal, doi:10.17909/T9G593: the colour global maps (TIFF)",
    licence: "CC BY 4.0 (MAST: 'These HLSP data products are licensed for use under CC BY 4.0', read 2026-12-19)",
    credit: "Outer planet maps of the year: NASA/ESA/STScI, A. Simon (NASA GSFC) and the OPAL team, CC BY 4.0",
    acknowledgement:
      "This work used data acquired from the NASA/ESA HST Space Telescope, associated with OPAL program (PI: Simon, GO13937), and archived by the Space Telescope Science Institute, which is operated by the Association of Universities for Research in Astronomy, Inc., under NASA contract NAS 5-26555. All maps are available at http://dx.doi.org/10.17909/T9G593.",
    retrieved,
    projection:
      "equirectangular, longitude -180 at the left edge to +180 east at the right, planetocentric latitude, north up; unimaged pixels from the planet's base map (public/textures), tinted to the OPAL map's median and feathered into it",
    built:
      "tools/textures/opal.ts: the first readable rotation of each year, reprojected from OPAL's planetographic layout given in each map's readme, its unimaged part filled from the base map",
    maps,
  };
  writeFileSync(path("data/opal.json"), stableStringify(manifest));
  console.log(`opal: ${maps.length} maps`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message, (e as Error).cause ?? "");
    process.exit(1);
  });
}
