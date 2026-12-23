import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { joinRotations, parseRotation } from "../../../tools/wso/parse";
import { AU_KM } from "../constants";
import { formatUtc, parseUtc } from "../time/scales";
import {
  carringtonAt,
  carringtonTime,
  fieldAt,
  fieldAtEarth,
  hcsStanding,
  neutralSegments,
  openHcs,
  sectorCrossings,
  sheetField,
  sheetMesh,
  sheetPoint,
} from "./hcs";
import { decodeHcs, HCS_COLUMNS, HCS_ROWS, rowSine } from "./hcsfile";
import { earthDirection } from "./sunimage";

// T-288 (VN-SCN-031). References: the start times of Carrington rotations in WSO's tilt angle table
// (http://wso.stanford.edu/Tilts.html), and values read by hand from WSO's chart of CR 1642 (testdata/wso).

const DAY = 86_400;
const text = (cr: number) => readFileSync(new URL(`../../../testdata/wso/WSO-R250.${cr}.txt`, import.meta.url), "utf8");
const one = openHcs(joinRotations(1642, [parseRotation(text(1642), 1642)]));
const file = readFileSync(new URL("../../../public/spaceweather/hcs.bin", import.meta.url));
const all = openHcs(decodeHcs(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer));

describe("heliospheric current sheet (T-288)", () => {
  it("VN-SCN-031: rotations start when the almanac and WSO say they do", () => {
    // Meeus, Astronomical Algorithms, ch. 29: the start of rotation C (0.1454 days: Earth's uneven speed, 1.915
    // degrees at 13.2 degrees a day)
    const meeus = (c: number) => {
      const m = ((281.96 + 26.882476 * c) * Math.PI) / 180;
      const jd =
        2398140.227 + 27.2752316 * c + 0.1454 * Math.sin(m) - 0.0085 * Math.sin(2 * m) - 0.0141 * Math.cos(2 * m);
      return (jd - 2451545) * DAY;
    };
    for (const cr of [1642, 1650, 1700, 1845, 2008, 2302]) {
      const t = carringtonTime(cr);
      expect(Math.abs(t - meeus(cr)), `${cr} ${formatUtc(t)}`).toBeLessThan(0.5 * 3600);
      expect(carringtonAt(t)).toBeCloseTo(cr, 6);
    }
    // WSO's table gives mean rotations, without the 3.5 hours Earth's uneven speed moves them by
    for (const [cr, iso] of [
      [1642, "1976-05-27T15:30:00Z"],
      [1650, "1976-12-31T20:30:00Z"],
      [1700, "1980-09-25T14:30:00Z"],
    ] as const)
      expect(Math.abs(carringtonTime(cr) - parseUtc(iso))).toBeLessThan(4.5 * 3600);
  });

  it("VN-SCN-031: the sheet's latitude at a known rotation is where the chart changes sign", () => {
    // CR 1642, longitude 5: +0.629 at sine latitude 1.5/15 and -0.329 at 0.5/15, one sign change
    const sine = (1.5 - 0.629 / (0.629 + 0.329)) / 15;
    expect((Math.asin(sine) * 180) / Math.PI).toBeCloseTo(3.22, 1);
    const seg = neutralSegments(one, 71, 72);
    expect([...seg.subarray(0, 2)].concat([...seg.subarray(2, 4)])).toContain(71);
    const at = seg[0] === 71 ? seg[1]! : seg[3]!;
    expect(at).toBeCloseTo(sine, 6);
    expect(sheetField(one, 71, rowSine(13))).toBeCloseTo(0.629, 5);
  });

  it("VN-SCN-031: outward field lies on the left of every piece of the neutral line", () => {
    const s = neutralSegments(all, 300 * HCS_COLUMNS, 306 * HCS_COLUMNS);
    expect(s.length).toBeGreaterThan(4 * 6 * HCS_COLUMNS * 0.9);
    let wrong = 0;
    for (let i = 0; i < s.length; i += 4) {
      const dc = s[i + 2]! - s[i]!;
      const dr = (s[i + 3]! - s[i + 1]!) * 15;
      const l = Math.hypot(dc, dr);
      if (l < 0.5) continue; // a corner cut off a cell
      const left = sheetField(
        all,
        (s[i]! + s[i + 2]!) / 2 - (0.1 * dr) / l,
        (s[i + 1]! + s[i + 3]!) / 2 + (0.1 * dc) / l / 15,
      );
      if (left < 0) wrong++;
    }
    expect(wrong).toBeLessThan(s.length / 4 / 200);
  });

  it("VN-SCN-031: the sheet's front faces (amber) look to the side where the field points outward", () => {
    const t = parseUtc("2009-04-01T00:00:00Z");
    const mesh = sheetMesh(all, t, 0);
    const p = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
    let [right, wrong] = [0, 0];
    for (let k = 0; k < mesh.index.length; k += 3 * 97) {
      const r = [0, 1, 2].map((i) => sheetPoint(mesh, mesh.index[k + i]!, t, p[i]!));
      if (Math.min(...r) < 1 || Math.max(...r) > 6) continue;
      const [a, b, c] = p as [Float64Array, Float64Array, Float64Array];
      const u = [0, 1, 2].map((i) => b[i]! - a[i]!);
      const v = [0, 1, 2].map((i) => c[i]! - a[i]!);
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const l = Math.hypot(...n);
      const at = (s: number) =>
        fieldAt(
          all,
          a.map((x, i) => (x + b[i]! + c[i]!) / 3 + (s * 0.05 * AU_KM * n[i]!) / l),
          t,
        );
      const [front, back] = [at(1), at(-1)];
      if (Number.isNaN(front) || front >= 0 === back >= 0) continue; // a fold or the seam behind the Sun
      if (front > 0) right++;
      else wrong++;
    }
    expect(right).toBeGreaterThan(30);
    expect(wrong).toBeLessThan(0.05 * right);
  });

  it("VN-SCN-031: when Earth crosses a sector, the drawn sheet passes through Earth", () => {
    const t0 = parseUtc("2009-03-01T00:00:00Z");
    const x = sectorCrossings(all, t0, t0 + 60 * DAY);
    expect(x.length).toBeGreaterThanOrEqual(2);
    x.forEach((c, i) => i > 0 && expect(c.outward).toBe(!x[i - 1]!.outward));
    const e = new Float64Array(3);
    const p = new Float64Array(3);
    for (const c of x) {
      expect(fieldAtEarth(all, c.t) >= 0).toBe(c.outward);
      const mesh = sheetMesh(all, c.t + 4 * DAY, 10);
      earthDirection(c.t, e);
      let near = Infinity;
      for (let k = 0; k < mesh.vertices.length / 3; k++) {
        sheetPoint(mesh, k, c.t, p);
        near = Math.min(near, Math.hypot(p[0]! / AU_KM - e[0]!, p[1]! / AU_KM - e[1]!, p[2]! / AU_KM - e[2]!));
      }
      // vertices are 0.31 AU apart along the wind and up to 0.09 AU across it
      expect(near).toBeLessThan(0.17);
    }
  });

  it("VN-SCN-031: the sheet has few open edges where one rotation's map gives way to the next", () => {
    // in the quiet 1996 the line is single everywhere: every edge between 5 and 50 AU is shared by two triangles, but
    // for slivers where the line bends within a cell
    const t = parseUtc("1996-06-01T00:00:00Z");
    const mesh = sheetMesh(all, t, 0);
    const uses = new Map<string, number>();
    const key = (k: number) => {
      const [a, z, left] = [0, 1, 2].map((i) => mesh.vertices[3 * k + i]!);
      const turn = (((a! / (2 * Math.PI)) % 1) + 1.0001) % 1;
      return `${turn.toFixed(3)},${z!.toFixed(4)},${left!.toFixed(2)}`;
    };
    for (let i = 0; i < mesh.index.length; i += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [mesh.index[i + e]!, mesh.index[i + ((e + 1) % 3)]!];
        const left = mesh.vertices[3 * a + 2]!;
        if (left > -21 || left < -210) continue;
        const [ka, kb] = [key(a), key(b)];
        if (ka !== kb) uses.set([ka, kb].sort().join("|"), (uses.get([ka, kb].sort().join("|")) ?? 0) + 1);
      }
    const open = [...uses.values()].filter((n) => n === 1).length;
    expect(uses.size).toBeGreaterThan(10_000);
    expect(open / uses.size).toBeLessThan(0.04);
  });

  it("VN-SCN-031: past the record the last whole rotation repeats, before it there is none", () => {
    expect(all.first).toBe(1642);
    expect(hcsStanding(all, parseUtc("1976-01-01T00:00:00Z"))).toBe("before");
    expect(hcsStanding(all, parseUtc("2001-01-01T00:00:00Z"))).toBe("measured");
    expect(hcsStanding(all, all.end + DAY)).toBe("repeated");
    expect(Number.isNaN(sheetField(all, -5, 0))).toBe(true);
    const c = all.lastWhole * HCS_COLUMNS + 10;
    expect(sheetField(all, c + 40 * HCS_COLUMNS, 0.2)).toBe(sheetField(all, c, 0.2));
    expect(all.field.length).toBe(all.count * HCS_COLUMNS * HCS_ROWS);
  });
});
