import { describe, expect, it } from "vitest";
import { decodeLzw, readSmallTiff } from "./lzw.ts";

/** Codes packed MSB-first at the given widths (TIFF 6.0 section 13). */
function pack(codes: [code: number, width: number][]): Uint8Array {
  const bits = codes.flatMap(([c, w]) => Array.from({ length: w }, (_, k) => (c >> (w - 1 - k)) & 1));
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((b, k) => (out[k >> 3]! |= b << (7 - (k & 7))));
  return out;
}

/** A big-endian TIFF of one 8-bit band, LZW, `rows` rows per strip, with the strips given. */
function tiff(width: number, height: number, rows: number, strips: Uint8Array[]): Uint8Array {
  const tags: [number, number, number, number][] = [
    [256, 3, 1, width],
    [257, 3, 1, height],
    [258, 3, 1, 8],
    [259, 3, 1, 5],
    [262, 3, 1, 1],
    [273, 4, strips.length, 0],
    [277, 3, 1, 1],
    [278, 3, 1, rows],
    [279, 4, strips.length, 0],
  ];
  const ifd = 8;
  const arrays = ifd + 2 + 12 * tags.length + 4;
  const dataAt = arrays + 8 * strips.length;
  const size = dataAt + strips.reduce((s, x) => s + x.length, 0);
  const buf = new Uint8Array(size);
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 0x4d4d);
  dv.setUint16(2, 42);
  dv.setUint32(4, ifd);
  dv.setUint16(ifd, tags.length);
  let at = dataAt;
  strips.forEach((s, k) => {
    dv.setUint32(arrays + 4 * k, at);
    dv.setUint32(arrays + 4 * strips.length + 4 * k, s.length);
    buf.set(s, at);
    at += s.length;
  });
  tags.forEach(([tag, type, count, value], i) => {
    const p = ifd + 2 + 12 * i;
    dv.setUint16(p, tag);
    dv.setUint16(p + 2, type);
    dv.setUint32(p + 4, count);
    if (tag === 273 || tag === 279) {
      if (count === 1) dv.setUint32(p + 8, dv.getUint32(arrays + (tag === 279 ? 4 * strips.length : 0)));
      else dv.setUint32(p + 8, arrays + (tag === 279 ? 4 * strips.length : 0));
    } else if (type === 3) dv.setUint16(p + 8, value);
    else dv.setUint32(p + 8, value);
  });
  return buf;
}

describe("TIFF LZW (T-167)", () => {
  it("VN-EXT-023: decodes a table entry and the code that is not yet in the table", () => {
    // Clear, A, B, 258 (= AB), EOI
    expect([
      ...decodeLzw(
        pack([
          [256, 9],
          [65, 9],
          [66, 9],
          [258, 9],
          [257, 9],
        ]),
        4,
      ),
    ]).toEqual([65, 66, 65, 66]);
    // Clear, A, 258 (= AA, not yet in the table when read), EOI
    expect([
      ...decodeLzw(
        pack([
          [256, 9],
          [65, 9],
          [258, 9],
          [257, 9],
        ]),
        3,
      ),
    ]).toEqual([65, 65, 65]);
    expect(() =>
      decodeLzw(
        pack([
          [256, 9],
          [65, 9],
          [300, 9],
        ]),
        3,
      ),
    ).toThrow(/beyond the table/);
  });

  it("VN-EXT-023: codes widen to 10 bits one code early, after entry 510", () => {
    // 255 literals add entries 258..511 (the last on the 255th); the 10-bit width starts after entry 510 is added
    const codes: [number, number][] = [[256, 9]];
    for (let k = 0; k < 254; k++) codes.push([k, 9]);
    codes.push([254, 10], [257, 10]);
    const out = decodeLzw(pack(codes), 255);
    expect(out[254]).toBe(254);
    expect(out[0]).toBe(0);
  });

  it("VN-EXT-023: a big-endian, stripped TIFF reads into rows from the north", () => {
    const strip1 = pack([
      [256, 9],
      [10, 9],
      [20, 9],
      [30, 9],
      [40, 9],
      [257, 9],
    ]);
    const strip2 = pack([
      [256, 9],
      [0, 9],
      [258, 9],
      [257, 9],
    ]);
    const r = readSmallTiff(tiff(2, 3, 2, [strip1, strip2]));
    expect([r.width, r.height]).toEqual([2, 3]);
    expect([...r.data]).toEqual([10, 20, 30, 40, 0, 0]);
  });
});
