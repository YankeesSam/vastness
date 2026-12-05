// T-167 (VN-EXT-023): the small USGS maps of the Uranian moons that JPL's Solar System Simulator serves
// (space.jpl.nasa.gov/tmaps, 1440 x 720) are TIFFs of one 8-bit band, LZW-compressed in strips, big-endian. This reads
// them whole (a few hundred kB) into rows; tools/topo/grid.ts readTiff is for the large uncompressed mosaics read by
// offset.

/** TIFF LZW (Adobe TIFF 6.0 section 13): codes MSB-first, 9 to 12 bits, the width growing one code early. */
export function decodeLzw(src: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  let n = 0;
  const table: Uint8Array[] = [];
  const reset = (): void => {
    table.length = 0;
    for (let i = 0; i < 256; i++) table.push(Uint8Array.of(i));
    table.push(new Uint8Array(0), new Uint8Array(0));
  };
  reset();
  let bit = 0;
  let width = 9;
  const next = (): number => {
    let code = 0;
    for (let k = 0; k < width; k++) {
      const byte = src[bit >> 3];
      if (byte === undefined) return 257;
      code = (code << 1) | ((byte >> (7 - (bit & 7))) & 1);
      bit++;
    }
    return code;
  };
  const put = (s: Uint8Array): void => {
    const room = Math.min(s.length, expected - n);
    out.set(room === s.length ? s : s.subarray(0, room), n);
    n += room;
  };
  let prev: Uint8Array | null = null;
  for (;;) {
    const code = next();
    if (code === 257) break;
    if (code === 256) {
      reset();
      width = 9;
      prev = null;
      continue;
    }
    let entry: Uint8Array;
    if (code < table.length) entry = table[code]!;
    else if (code === table.length && prev) {
      entry = new Uint8Array(prev.length + 1);
      entry.set(prev);
      entry[prev.length] = prev[0]!;
    } else throw new Error(`LZW code ${code} beyond the table (${table.length})`);
    put(entry);
    if (prev) {
      const add = new Uint8Array(prev.length + 1);
      add.set(prev);
      add[prev.length] = entry[0]!;
      table.push(add);
    }
    prev = entry;
    if (table.length + 1 >= 1 << width && width < 12) width++;
  }
  if (n !== expected) throw new Error(`LZW strip gave ${n} bytes, expected ${expected}`);
  return out;
}

export interface Raster {
  width: number;
  height: number;
  /** One byte per cell, rows from the north. */
  data: Uint8Array;
}

/** A whole TIFF of one 8-bit band, uncompressed or LZW without a predictor, either byte order. */
export function readSmallTiff(buf: Uint8Array): Raster {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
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
  const one = (tag: number, fallback?: number): number => values(tag, fallback)[0]!;
  const width = one(256);
  const height = one(257);
  const compression = one(259, 1);
  if (one(258) !== 8 || one(277, 1) !== 1 || ![1, 5].includes(compression) || one(317, 1) !== 1)
    throw new Error("TIFF is not one 8-bit band, uncompressed or LZW without a predictor");
  const rows = one(278, height);
  const offsets = values(273);
  const counts = values(279);
  const data = new Uint8Array(width * height);
  offsets.forEach((off, k) => {
    const n = Math.min(rows, height - k * rows) * width;
    const strip = buf.subarray(off, off + counts[k]!);
    data.set(compression === 5 ? decodeLzw(strip, n) : strip.subarray(0, n), k * rows * width);
  });
  return { width, height, data };
}
