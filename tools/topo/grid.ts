// T-111 (VN-SCN-006): turns global elevation grids (16-bit integer or float, equirectangular) into colour-coded shaded
// relief. Rows are fed one at a time, so a 531 MB mosaic never sits in memory. Pure.

/** An equirectangular grid of `width` x `height` metres, row 0 at the north, column 0 starting at longitude -180. */
export interface Grid {
  width: number;
  height: number;
  data: Float32Array;
}

/** Area-weighted reduction of a wide grid, fed row by row from the north. Values equal to `nodata` are left out. */
export class Reducer {
  private readonly sum: Float64Array;
  private readonly weight: Float64Array;
  private row = 0;

  private readonly inWidth: number;
  private readonly inHeight: number;
  readonly width: number;
  readonly height: number;
  private readonly nodata: number | null;

  constructor(inWidth: number, inHeight: number, width: number, height: number, nodata: number | null) {
    this.inWidth = inWidth;
    this.inHeight = inHeight;
    this.width = width;
    this.height = height;
    this.nodata = nodata;
    if (inWidth < width || inHeight < height) throw new RangeError("the source grid is coarser than the target");
    this.sum = new Float64Array(width * height);
    this.weight = new Float64Array(width * height);
  }

  add(values: ArrayLike<number>): void {
    if (values.length !== this.inWidth) throw new RangeError(`row of ${values.length}, expected ${this.inWidth}`);
    if (this.row >= this.inHeight) throw new RangeError("too many rows");
    const y0 = (this.row * this.height) / this.inHeight;
    const y1 = ((this.row + 1) * this.height) / this.inHeight;
    this.row++;
    const sx = this.width / this.inWidth;
    for (let j = Math.floor(y0); j < y1 - 1e-9; j++) {
      const wy = Math.min(y1, j + 1) - Math.max(y0, j);
      for (let i = 0; i < this.inWidth; i++) {
        const v = values[i]!;
        if (v === this.nodata || !Number.isFinite(v)) continue;
        const x0 = i * sx;
        const x1 = x0 + sx;
        for (let k = Math.floor(x0); k < x1 - 1e-9; k++) {
          const w = wy * (Math.min(x1, k + 1) - Math.max(x0, k));
          const o = j * this.width + k;
          this.sum[o]! += w * v;
          this.weight[o]! += w;
        }
      }
    }
  }

  /**
   * The reduced grid; cells with no data are filled from their neighbours, or with `fillValue` (T-164: an image's
   * unimaged regions in one plain tone). `westEdge` is column 0's longitude.
   */
  finish(westEdge: 0 | -180, scale = 1, fillValue?: number): Grid {
    if (this.row !== this.inHeight) throw new RangeError(`${this.row} rows of ${this.inHeight}`);
    const { width, height } = this;
    const data = new Float32Array(width * height);
    const shift = westEdge === 0 ? width / 2 : 0;
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const o = j * width + ((i + shift) % width);
        data[j * width + i] = this.weight[o]! > 0 ? (this.sum[o]! / this.weight[o]!) * scale : NaN;
      }
    if (fillValue === undefined) fill(data, width, height);
    else for (let k = 0; k < data.length; k++) if (Number.isNaN(data[k]!)) data[k] = fillValue;
    return { width, height, data };
  }
}

/** Fills NaN cells with the mean of their known neighbours, ring by ring (longitude wraps). */
function fill(d: Float32Array, w: number, h: number): void {
  for (let pass = 0; pass < w; pass++) {
    const set: [number, number][] = [];
    let left = 0;
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (!Number.isNaN(d[j * w + i]!)) continue;
        left++;
        let s = 0;
        let n = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const y = j + b;
            if (y < 0 || y >= h) continue;
            const v = d[y * w + ((i + a + w) % w)]!;
            if (Number.isNaN(v)) continue;
            s += v;
            n++;
          }
        if (n > 0) set.push([j * w + i, s / n]);
      }
    if (left === 0) return;
    if (set.length === 0) throw new Error("grid has no data");
    for (const [o, v] of set) d[o] = v;
  }
}

/** Elevation at a planetocentric latitude and east longitude (degrees), nearest cell. */
export function elevationAt(g: Grid, lat: number, lon: number): number {
  const i = Math.floor((((lon + 540) % 360) / 360) * g.width);
  const j = Math.min(g.height - 1, Math.max(0, Math.floor(((90 - lat) / 180) * g.height)));
  return g.data[j * g.width + i]!;
}

export interface TiffInfo {
  width: number;
  height: number;
  /** File offset of row 0; rows follow one another. */
  offset: number;
  /** Bytes per sample: 2 (signed) or 1 (unsigned). */
  bytes: 1 | 2;
  /** Bands: 1, or 3 (8-bit, planar: all of band 0's rows, then band 1's, then band 2's). */
  samples: 1 | 3;
}

/** An uncompressed little-endian GeoTIFF of one signed 16-bit band with contiguous rows (what the USGS mosaics are). */
export function readTiff(read: (at: number, n: number) => Uint8Array): TiffInfo {
  const u = (at: number, size: 2 | 4): number => {
    const b = read(at, size);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return size === 2 ? dv.getUint16(0, true) : dv.getUint32(0, true);
  };
  if (u(0, 2) !== 0x4949 || u(2, 2) !== 42) throw new Error("not a little-endian TIFF");
  const ifd = u(4, 4);
  const tags = new Map<number, { type: number; count: number; at: number }>();
  const n = u(ifd, 2);
  for (let i = 0; i < n; i++) {
    const at = ifd + 2 + 12 * i;
    tags.set(u(at, 2), { type: u(at + 2, 2), count: u(at + 4, 4), at: at + 8 });
  }
  const value = (tag: number, fallback?: number): number => {
    const t = tags.get(tag);
    if (!t) {
      if (fallback === undefined) throw new Error(`TIFF tag ${tag} missing`);
      return fallback;
    }
    const size = t.type === 3 ? 2 : 4;
    // a value that does not fit the entry's 4 bytes is stored elsewhere; the first is read (bands share it)
    return u(t.count * size > 4 ? u(t.at, 4) : t.at, size);
  };
  const width = value(256);
  const height = value(257);
  // T-164: also one unsigned 8-bit band (the USGS image mosaics)
  const bits = value(258);
  const format = value(339, 1);
  const samples = value(277, 1);
  if (
    !((bits === 16 && format === 2) || (bits === 8 && format === 1)) ||
    value(259, 1) !== 1 ||
    ![1, 3].includes(samples)
  )
    throw new Error("TIFF is not one uncompressed signed 16-bit or unsigned 8-bit band");
  // T-167: three 8-bit bands, planar (Triton's colour mosaic)
  if (samples === 3 && (bits !== 8 || value(284, 1) !== 2)) throw new Error("TIFF bands are not 8-bit and planar");
  const bytes = bits / 8;
  const strips = tags.get(273)!;
  const rows = value(278, height);
  const table = strips.count === 1 ? strips.at : u(strips.at, 4);
  const offset = u(table, 4);
  for (let k = 1; k < strips.count; k++)
    if (u(table + 4 * k, 4) !== offset + k * rows * width * bytes) throw new Error("TIFF strips are not contiguous");
  return { width, height, offset, bytes: bytes as 1 | 2, samples: samples as 1 | 3 };
}

export type Stop = readonly [metres: number, r: number, g: number, b: number];

/** The colour of an elevation: linear between the ramp's stops, held at its ends. */
export function rampColour(ramp: readonly Stop[], m: number, out: [number, number, number]): void {
  let k = 0;
  while (k < ramp.length - 2 && m >= ramp[k + 1]![0]) k++;
  const a = ramp[k]!;
  const b = ramp[k + 1]!;
  const f = Math.min(1, Math.max(0, (m - a[0]) / (b[0] - a[0])));
  for (let c = 0; c < 3; c++)
    out[c as 0 | 1 | 2] = a[(c + 1) as 1 | 2 | 3] + f * (b[(c + 1) as 1 | 2 | 3] - a[(c + 1) as 1 | 2 | 3]);
}

const DEG = Math.PI / 180;

/**
 * Colour-coded shaded relief, RGB, 3 bytes per cell: the ramp times a hillshade lit from the north-west at 45 degrees
 * over slopes steepened by `exaggeration`.
 */
export function relief(g: Grid, ramp: readonly Stop[], radiusKm: number, exaggeration: number): Uint8Array {
  const { width: w, height: h, data: d } = g;
  const out = new Uint8Array(3 * w * h);
  const rgb: [number, number, number] = [0, 0, 0];
  const cell = ((Math.PI * radiusKm * 1000) / h) * 2; // metres across two rows
  for (let j = 0; j < h; j++) {
    const north = Math.max(0, j - 1);
    const south = Math.min(h - 1, j + 1);
    // toward the poles a cell narrows: compare cells the same distance apart
    const cos = Math.max(0.02, Math.cos((90 - ((j + 0.5) * 180) / h) * DEG));
    const reach = Math.min(w / 8, Math.max(1, Math.round(1 / cos)));
    const dx = cell * cos * reach;
    for (let i = 0; i < w; i++) {
      const east = d[j * w + ((i + reach) % w)]!;
      const west = d[j * w + ((i - reach + w) % w)]!;
      const zx = (exaggeration * (east - west)) / dx;
      const zy = (exaggeration * (d[north * w + i]! - d[south * w + i]!)) / ((cell * (south - north)) / 2);
      // light from (-1, 1, sqrt 2)/2 (east, north, up); flat ground is 0.707
      const shade = (0.5 * zx - 0.5 * zy + Math.SQRT1_2) / Math.sqrt(1 + zx * zx + zy * zy);
      const k = 0.35 + 0.65 * Math.min(1.35, Math.max(0, shade / Math.SQRT1_2));
      rampColour(ramp, d[j * w + i]!, rgb);
      const o = 3 * (j * w + i);
      for (let c = 0; c < 3; c++) out[o + c] = Math.min(255, Math.round(rgb[c as 0 | 1 | 2] * k));
    }
  }
  return out;
}

/** A 2-dimensional Float32 array from an OPeNDAP 2 binary response (.dods), big-endian. */
export function readDods(b: Uint8Array, name: string, height: number, width: number): Float32Array {
  const mark = new TextEncoder().encode("\nData:\n");
  let at = -1;
  for (let i = 0; i < Math.min(b.length, 8192) && at < 0; i++) if (mark.every((c, k) => b[i + k] === c)) at = i;
  if (at < 0) throw new Error("dods: no data section");
  const head = new TextDecoder().decode(b.subarray(0, at));
  if (!new RegExp(`Float32 ${name}\\[lat = ${height}\\]\\[lon = ${width}\\]`).test(head))
    throw new Error(`dods: not Float32 ${name}[${height}][${width}]`);
  const dv = new DataView(b.buffer, b.byteOffset + at + mark.length);
  const n = height * width;
  if (dv.getUint32(0) !== n || dv.byteLength < 8 + 4 * n) throw new Error("dods: wrong length");
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = dv.getFloat32(8 + 4 * i);
  return out;
}
