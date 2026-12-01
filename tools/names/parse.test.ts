import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { namesText, parseDbf, selectFeatures, unzipOne } from "./parse";

const enc = new TextEncoder();

function dbf(fields: [string, number][], rows: string[][], deleted: number[] = []): Uint8Array {
  const size = 1 + fields.reduce((n, f) => n + f[1], 0);
  const header = 32 + 32 * fields.length + 1;
  const b = new Uint8Array(header + rows.length * size).fill(0x20, header);
  const dv = new DataView(b.buffer);
  dv.setUint32(4, rows.length, true);
  dv.setUint16(8, header, true);
  dv.setUint16(10, size, true);
  fields.forEach(([n, l], i) => {
    b.set(enc.encode(n), 32 + 32 * i);
    b[32 + 32 * i + 16] = l;
  });
  b[header - 1] = 0x0d;
  rows.forEach((r, k) => {
    let p = header + k * size;
    if (deleted.includes(k)) b[p] = 0x2a;
    p++;
    r.forEach((v, i) => {
      b.set(enc.encode(v), p);
      p += fields[i]![1];
    });
  });
  return b;
}

function zip(files: [string, Uint8Array, 0 | 8][]): Uint8Array {
  const parts: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let at = 0;
  for (const [name, data, method] of files) {
    const n = enc.encode(name);
    const body = method ? new Uint8Array(deflateRawSync(data)) : data;
    const local = new Uint8Array(30 + n.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(26, n.length, true);
    local.set(n, 30);
    const c = new Uint8Array(46 + n.length);
    const d = new DataView(c.buffer);
    d.setUint32(0, 0x02014b50, true);
    d.setUint16(10, method, true);
    d.setUint32(20, body.length, true);
    d.setUint32(24, data.length, true);
    d.setUint16(28, n.length, true);
    d.setUint32(42, at, true);
    c.set(n, 46);
    parts.push(local, body);
    dir.push(c);
    at += local.length + body.length;
  }
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(10, files.length, true);
  e.setUint32(16, at, true);
  return new Uint8Array(Buffer.concat([...parts, ...dir, end]));
}

describe("gazetteer parsing (T-103)", () => {
  it("VN-EXT-008: reads a deflated or stored member and refuses a damaged zip", () => {
    const data = enc.encode("hello hello hello");
    const z = zip([
      ["a.shp", enc.encode("no"), 0],
      ["a.dbf", data, 8],
    ]);
    expect(new TextDecoder().decode(unzipOne(z, ".dbf"))).toBe("hello hello hello");
    expect(new TextDecoder().decode(unzipOne(z, ".shp"))).toBe("no");
    expect(() => unzipOne(z, ".prj")).toThrow(/no .prj/);
    expect(() => unzipOne(new Uint8Array(40), ".dbf")).toThrow(/not a zip/);
  });

  it("VN-EXT-008: keeps adopted features with a size, east longitudes -180..180, largest first", () => {
    const fields: [string, number][] = [
      ["name", 20],
      ["diameter", 10],
      ["center_lon", 10],
      ["center_lat", 10],
      ["code", 4],
      ["approval", 16],
    ];
    const ok = "Adopted by IAU";
    const rows = [
      ["Tycho", "85.2938", "348.7847", "-43.2958", "AA", ok],
      ["Tycho A", "29", "348", "-40", "SF", ok],
      ["Solis Lacus", "0", "270", "-28", "AL", ok],
      ["Mare Imbrium", "1145.53", "345", "34.7", "ME", ok],
      ["Statio X", "0.009", "23.4732", "0.6741", "ST", ok],
      ["Dropped", "50", "0", "0", "AA", "Dropped"],
      ["Côme", "10", "1", "2", "AA", ok],
      ["Gone", "10", "1", "2", "AA", ok],
    ];
    const parsed = parseDbf(dbf(fields, rows, [7]));
    expect(parsed).toHaveLength(7);
    const f = selectFeatures(parsed);
    expect(f).toEqual([
      ["Mare Imbrium", 34.7, -15, 1146, 0],
      ["Tycho", -43.296, -11.215, 85.29, 0],
      ["Côme", 2, 1, 10, 0],
      ["Statio X", 0.674, 23.473, 0.009, 1],
    ]);
    const text = namesText({ id: 301, source: "s", retrieved: "2026-12-01", credit: "c", features: f });
    expect(JSON.parse(text)).toMatchObject({ id: 301, features: f });
    expect(text.split("\n")).toHaveLength(7);
  });
});
