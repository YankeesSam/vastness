import { describe, expect, it } from "vitest";
import { elevationAt, rampColour, readDods, readTiff, Reducer, relief, type Grid, type Stop } from "./grid";

const RAMP: Stop[] = [
  [-100, 0, 0, 200],
  [0, 100, 100, 100],
  [100, 200, 0, 0],
];

describe("topography grids (T-111)", () => {
  it("VN-SCN-006: reduces by area, turns a 0..360 grid to -180..180 and fills gaps", () => {
    // 8x4 to 4x2, values by column; one 2x2 block has no data
    const r = new Reducer(8, 4, 4, 2, -32768);
    for (let j = 0; j < 4; j++) r.add(Array.from({ length: 8 }, (_, i) => (j < 2 && i < 2 ? -32768 : i * 10)));
    const g = r.finish(0);
    // source columns 4..7 (180..360 east) come first
    expect([...g.data.subarray(4, 8)]).toEqual([45, 65, 5, 25]);
    expect([g.data[0], g.data[1], g.data[3]]).toEqual([45, 65, 25]);
    expect(g.data[2]).toBeCloseTo((65 + 25 + 65 + 5 + 25) / 5, 5); // filled from its neighbours
    // a non-integer ratio keeps the mean
    const q = new Reducer(5, 3, 2, 1, null);
    for (let j = 0; j < 3; j++) q.add([0, 10, 20, 30, 40]);
    const f = q.finish(-180);
    expect(f.data[0]).toBeCloseTo((0 + 10 + 0.5 * 20) / 2.5, 5);
    expect((f.data[0]! + f.data[1]!) / 2).toBeCloseTo(20, 5);
    expect(() => new Reducer(2, 2, 4, 2, null)).toThrow(/coarser/);
    expect(() => new Reducer(4, 2, 4, 2, null).finish(-180)).toThrow(/0 rows of 2/);
  });

  it("VN-SCN-006: elevations are looked up by latitude and east longitude", () => {
    const g: Grid = { width: 4, height: 2, data: Float32Array.from([1, 2, 3, 4, 5, 6, 7, 8]) };
    expect(elevationAt(g, 45, -135)).toBe(1);
    expect(elevationAt(g, 45, 225)).toBe(1);
    expect(elevationAt(g, 45, 10)).toBe(3);
    expect(elevationAt(g, -45, 179)).toBe(8);
    expect(elevationAt(g, -90, -180)).toBe(5);
  });

  it("VN-SCN-006: the ramp is linear between stops; slopes facing north-west are brighter than south-east ones", () => {
    const c: [number, number, number] = [0, 0, 0];
    rampColour(RAMP, -50, c);
    expect(c).toEqual([50, 50, 150]);
    rampColour(RAMP, 1e6, c);
    expect(c).toEqual([200, 0, 0]);
    rampColour(RAMP, -1e6, c);
    expect(c).toEqual([0, 0, 200]);
    const w = 64;
    const h = 32;
    const ridge = new Float32Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ridge[j * w + i] = 20_000 - 1000 * Math.abs(i - 32);
    const px = relief({ width: w, height: h, data: ridge }, [[-1e6, 100, 100, 100], [1e6, 100, 100, 100]], 1000, 5); // prettier-ignore
    const at = (i: number) => px[3 * (16 * w + i)]!;
    expect(at(20)).toBeGreaterThan(at(44)); // the west slope faces the light
    const flat = relief({ width: w, height: h, data: new Float32Array(w * h) }, RAMP, 1000, 5);
    expect(flat[3 * (16 * w + 5)]).toBe(100);
  });

  it("VN-SCN-006: reads an uncompressed 16-bit TIFF header and refuses others", () => {
    const make = (compression: number, gap = 0, bits = 16, format = 2, samples = 1, planar = 1): Uint8Array => {
      const b = new Uint8Array(400);
      const dv = new DataView(b.buffer);
      dv.setUint16(0, 0x4949, true);
      dv.setUint16(2, 42, true);
      dv.setUint32(4, 8, true);
      const tags: [number, number, number, number][] = [
        [256, 3, 1, 8],
        [257, 3, 1, 2],
        // three bands give a count of 3 and the values elsewhere, as Triton's mosaic
        [258, 3, samples, samples === 3 ? 380 : bits],
        [259, 3, 1, compression],
        [273, 4, 2, 200],
        [277, 3, 1, samples],
        [278, 3, 1, 1],
        [284, 3, 1, planar],
        [339, 3, samples, samples === 3 ? 390 : format],
      ];
      for (let k = 0; k < 3; k++) {
        dv.setUint16(380 + 2 * k, bits, true);
        dv.setUint16(390 + 2 * k, format, true);
      }
      dv.setUint16(8, tags.length, true);
      tags.forEach(([t, ty, c, v], i) => {
        dv.setUint16(10 + 12 * i, t, true);
        dv.setUint16(12 + 12 * i, ty, true);
        dv.setUint32(14 + 12 * i, c, true);
        dv.setUint32(18 + 12 * i, v, true);
      });
      dv.setUint32(200, 300, true);
      dv.setUint32(204, 300 + (8 * bits) / 8 + gap, true);
      return b;
    };
    const info = (b: Uint8Array) => readTiff((at, n) => b.subarray(at, at + n));
    expect(info(make(1))).toEqual({ width: 8, height: 2, offset: 300, bytes: 2, samples: 1 });
    // T-164: one unsigned 8-bit band (the USGS image mosaics); not a signed 8-bit one
    expect(info(make(1, 0, 8, 1))).toEqual({ width: 8, height: 2, offset: 300, bytes: 1, samples: 1 });
    // T-167: three 8-bit bands stored one after another (Triton's colour mosaic); not interleaved
    expect(info(make(1, 0, 8, 1, 3, 2))).toEqual({ width: 8, height: 2, offset: 300, bytes: 1, samples: 3 });
    expect(() => info(make(1, 0, 8, 1, 3, 1))).toThrow(/planar/);
    expect(() => info(make(1, 0, 16, 2, 3, 2))).toThrow(/planar/);
    expect(() => info(make(1, 0, 8, 2))).toThrow(/unsigned 8-bit/);
    expect(() => info(make(5))).toThrow(/uncompressed/);
    expect(() => info(make(1, 4))).toThrow(/contiguous/);
    expect(() => info(new Uint8Array(400))).toThrow(/not a little-endian TIFF/);
  });

  it("VN-SCN-006: reads an OPeNDAP float grid", () => {
    const head = new TextEncoder().encode("Dataset {\n Float32 z[lat = 1][lon = 2];\n} x;\n\nData:\n");
    const b = new Uint8Array(head.length + 16);
    b.set(head);
    const dv = new DataView(b.buffer, head.length);
    dv.setUint32(0, 2);
    dv.setUint32(4, 2);
    dv.setFloat32(8, 1.5);
    dv.setFloat32(12, -2);
    expect([...readDods(b, "z", 1, 2)]).toEqual([1.5, -2]);
    expect(() => readDods(b, "z", 2, 2)).toThrow(/not Float32/);
  });
});
