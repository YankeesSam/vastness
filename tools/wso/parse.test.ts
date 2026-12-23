import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeHcs, encodeHcs, HCS_COLUMNS, HCS_ROWS } from "../../src/core/spaceweather/hcsfile";
import { joinRotations, listedRotations, parseRotation, WSO_FIRST_CR } from "./parse";

// T-287 (VN-SCN-031): WSO charts recorded 2026-12-23: CR 1642 whole, CR 2302 cut off at longitude 50, CR 2303 not begun.

const text = (cr: number) => readFileSync(new URL(`../../testdata/wso/WSO-R250.${cr}.txt`, import.meta.url), "utf8");

describe("WSO source-surface charts (T-287)", () => {
  it("VN-SCN-031: a rotation is 72 longitudes of 30 latitudes, longitude 360 first, north first", () => {
    const f = parseRotation(text(1642), 1642);
    expect(f).toHaveLength(HCS_COLUMNS * HCS_ROWS);
    expect([f[0], f[29], f[30], f[71 * 30], f[71 * 30 + 13], f[71 * 30 + 14]]).toEqual([
      19.912, -22.132, 19.999, 20.952, 0.629, -0.329,
    ]);
    expect(f.some(Number.isNaN)).toBe(false);
  });

  it("VN-SCN-031: longitudes not yet observed are absent, a rotation not begun is dropped", () => {
    const f = parseRotation(text(2302), 2302);
    const column = (lon: number) => f.subarray(((360 - lon) / 5) * 30, ((360 - lon) / 5 + 1) * 30);
    expect(column(360)[0]).toBe(-2.991);
    expect(column(50).some(Number.isNaN)).toBe(false);
    expect(column(45).every(Number.isNaN)).toBe(true);
    const m = joinRotations(2302, [f, parseRotation(text(2303), 2303)]);
    expect([m.first, m.count]).toEqual([2302, 1]);
    expect(() => parseRotation("CT1642:360 1 2 3", 1642)).toThrow(/3 values/);
  });

  it("VN-SCN-031: the file keeps every sign, and the neutral line within a tenth of a grid step (0.4 degrees)", () => {
    const m = joinRotations(1642, [parseRotation(text(1642), 1642)]);
    const d = decodeHcs(encodeHcs(m));
    expect([d.first, d.count]).toEqual([1642, 1]);
    let crossings = 0;
    for (let i = 0; i < m.field.length; i++) {
      const [b, q] = [m.field[i]!, d.field[i]!];
      if (Math.abs(b) > 0.01) expect(Math.sign(q)).toBe(Math.sign(b));
      const next = m.field[i + 1]!;
      if (i % HCS_ROWS === HCS_ROWS - 1 || b >= 0 === next >= 0) continue;
      crossings++;
      expect(Math.abs(b / (b - next) - q / (q - d.field[i + 1]!))).toBeLessThan(0.1);
    }
    expect(crossings).toBeGreaterThanOrEqual(HCS_COLUMNS);
    expect(() => decodeHcs(new ArrayBuffer(20))).toThrow(/not a current sheet/);
  });

  it("VN-SCN-031: the list must have no gap", () => {
    const li = (n: number) => `<a href="synoptic/WSO-R250.${n}.txt">`;
    expect(listedRotations(li(1643) + li(1642) + li(1614))).toEqual([WSO_FIRST_CR, 1643]);
    expect(() => listedRotations(li(1642) + li(1644))).toThrow(/1643/);
  });
});
