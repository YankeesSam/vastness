import { describe, expect, it } from "vitest";
import { besselianYear, eccentricAnomaly, offsetDirection, relativePosition, type VisualOrbit } from "./binaries";

// T-180 (VN-EXT-032): visual-binary orbits. The catalogue check (ORB6's own ephemeris) is in tools/neighbours/orb6.test.ts.

const DEG = Math.PI / 180;

describe("visual-binary orbits (VN-EXT-032)", () => {
  it("VN-EXT-032: Kepler's equation solved to 1e-12 for e from 0 to 0.99", () => {
    for (const e of [0, 0.1, 0.5, 0.59142, 0.9, 0.99])
      for (let m = -7; m <= 7; m += 0.37) {
        const ea = eccentricAnomaly(m, e);
        const mm = m - 2 * Math.PI * Math.floor(m / (2 * Math.PI));
        expect(Math.abs(ea - e * Math.sin(ea) - mm), `e ${e} M ${m}`).toBeLessThan(1e-12);
      }
  });

  it("VN-EXT-032: Besselian epochs: J2000.0 is B2000.0012775 (Lieske 1979)", () => {
    expect(besselianYear(0)).toBeCloseTo(2000.001_277_5, 7);
    // B1950.0 = JD 2433282.4235
    expect(besselianYear((2_433_282.4235 - 2_451_545) * 86_400)).toBeCloseTo(1950, 6); // the JD is given to 1e-4 day, 3e-7 year
  });

  it("VN-EXT-032: a face-on circular orbit turns at a steady rate from the node, eastward from north", () => {
    const o: VisualOrbit = { periodYr: 4, aArcsec: 2, iDeg: 0, nodeDeg: 30, tPeriYr: 2000, e: 0, omegaDeg: 0 };
    for (const [yr, theta] of [
      [2000, 30],
      [2001, 120],
      [2002, 210],
      [2003, 300],
    ] as const) {
      const p = relativePosition(o, yr);
      expect(p.thetaDeg).toBeCloseTo(theta, 9);
      expect(p.rhoArcsec).toBeCloseTo(2, 12);
      expect(p.northArcsec).toBeCloseTo(2 * Math.cos(theta * DEG), 12);
      expect(p.eastArcsec).toBeCloseTo(2 * Math.sin(theta * DEG), 12);
    }
    // retrograde (i > 90): position angle decreases
    expect(relativePosition({ ...o, iDeg: 180 }, 2001).thetaDeg).toBeCloseTo(300, 9);
  });

  it("VN-EXT-032: separation is a(1 - e) at periastron and a(1 + e) at apastron when seen face on", () => {
    const o: VisualOrbit = { periodYr: 10, aArcsec: 5, iDeg: 0, nodeDeg: 0, tPeriYr: 2000, e: 0.6, omegaDeg: 0 };
    expect(relativePosition(o, 2000).rhoArcsec).toBeCloseTo(2, 12);
    expect(relativePosition(o, 2005).rhoArcsec).toBeCloseTo(8, 12);
  });

  it("VN-EXT-032: an offset north and east moves the direction by that angle, the right way", () => {
    const sep = (a: { raDeg: number; decDeg: number }, b: { raDeg: number; decDeg: number }): number => {
      const c =
        Math.sin(a.decDeg * DEG) * Math.sin(b.decDeg * DEG) +
        Math.cos(a.decDeg * DEG) * Math.cos(b.decDeg * DEG) * Math.cos((a.raDeg - b.raDeg) * DEG);
      return (Math.acos(Math.min(1, c)) / DEG) * 3600;
    };
    const p = { raDeg: 101.287155, decDeg: -16.716116 };
    const n = offsetDirection(p.raDeg, p.decDeg, 10, 0);
    expect(n.decDeg - p.decDeg).toBeCloseTo(10 / 3600, 9);
    expect(n.raDeg).toBeCloseTo(p.raDeg, 9);
    const e = offsetDirection(p.raDeg, p.decDeg, 0, 10);
    expect((e.raDeg - p.raDeg) * Math.cos(p.decDeg * DEG) * 3600).toBeCloseTo(10, 5);
    expect(sep(p, offsetDirection(p.raDeg, p.decDeg, 6, 8))).toBeCloseTo(10, 6);
    // across RA 0
    expect(offsetDirection(0.0001, 0, 0, -3.6).raDeg).toBeCloseTo(359.9991, 9);
  });
});
