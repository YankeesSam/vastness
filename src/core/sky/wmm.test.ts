import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { declinationDeg, magneticField } from "./wmm";
import { WMM2025, WMM2025_EPOCH } from "./wmm2025";

// T-251 (VN-UI-007): the World Magnetic Model against NOAA's own test values (WMM2025_TestValues.txt in
// WMM2025COF.zip, testdata/wmm/), not against this code's output.

const dir = new URL("../../../testdata/wmm/", import.meta.url);
const rows = readFileSync(new URL("WMM2025_TestValues.txt", dir), "utf8")
  .split("\n")
  .filter((l) => l.trim() && !l.startsWith("#"))
  .map((l) => l.trim().split(/\s+/).map(Number));

describe("WMM2025", () => {
  it("VN-UI-007: the embedded coefficients match NOAA's WMM.COF row for row", () => {
    const cof = readFileSync(new URL("WMM.COF", dir), "utf8").split("\n");
    expect(Number(cof[0]!.trim().split(/\s+/)[0])).toBe(WMM2025_EPOCH);
    const coef = cof
      .slice(1)
      .map((l) => l.trim().split(/\s+/).map(Number))
      .filter((r) => r.length === 6 && r[0]! <= 12);
    expect(coef.length).toBe(90);
    expect(WMM2025.map((r) => [...r])).toEqual(coef.map((r) => r.map((v) => (Object.is(v, -0) ? 0 : v))));
  });

  it("VN-UI-007: declination and field components agree with all 100 NOAA test values", () => {
    expect(rows.length).toBe(100);
    for (const [year, alt, lat, lon, d, i, h, x, y, z] of rows) {
      const f = magneticField(lat!, lon!, alt!, year!);
      const at = `${year} ${lat} ${lon} ${alt} km`;
      expect(f.d, at).toBeCloseTo(d!, 2); // the table gives D to 0.01 deg
      expect(f.i, at).toBeCloseTo(i!, 2);
      expect(Math.abs(f.x - x!), at).toBeLessThan(0.05); // nT
      expect(Math.abs(f.y - y!), at).toBeLessThan(0.05);
      expect(Math.abs(f.z - z!), at).toBeLessThan(0.05);
      expect(Math.abs(f.h - h!), at).toBeLessThan(0.05);
      expect(declinationDeg(lat!, lon!, alt!, year!)).toBeCloseTo(f.d, 12);
    }
  });
});
