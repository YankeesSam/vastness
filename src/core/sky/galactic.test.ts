import { describe, expect, it } from "vitest";
import { equatorialFromGalactic, galacticFromEquatorial, lonLatDeg, unitFromLonLatDeg } from "./galactic";
import { unitFromRaDec } from "./stars";

// T-196 (VN-SCN-007): the galactic frame, as the Hipparcos Catalogue defines it in ICRS (ESA 1997, SP-1200 vol 1,
// sec 1.5.3): north galactic pole at RA 192.85948, Dec +27.12825; the north celestial pole at galactic longitude
// 122.93192. The Galactic Centre direction (l = 0, b = 0) follows from those three numbers: RA 266.40499,
// Dec -28.93617 (ibid. eq. 1.5.9).

const lb = (ra: number, dec: number) => lonLatDeg(galacticFromEquatorial(unitFromRaDec(ra, dec)));

describe("galactic frame (VN-SCN-007)", () => {
  it("VN-SCN-007: the north galactic pole has b = +90", () => {
    expect(lb(192.85948, 27.12825)[1]).toBeCloseTo(90, 6);
  });

  it("VN-SCN-007: the north celestial pole lies at l = 122.93192", () => {
    const [l, b] = lb(0, 90);
    expect(l).toBeCloseTo(122.93192, 5);
    expect(b).toBeCloseTo(27.12825, 5);
  });

  it("VN-SCN-007: the Galactic Centre direction is l = 0, b = 0", () => {
    const [l, b] = lb(266.40499, -28.93617);
    // the printed RA and Dec carry five decimals: agreement to their rounding, 1e-5 deg
    expect(Math.min(l, 360 - l)).toBeLessThan(1e-5);
    expect(Math.abs(b)).toBeLessThan(1e-5);
  });

  it("VN-SCN-007: galactic to equatorial undoes equatorial to galactic", () => {
    for (const [l, b] of [
      [0, 0],
      [280.4652, -32.8884],
      [33.3, 71.2],
      [200, -89],
    ] as const) {
      const eq = equatorialFromGalactic(unitFromLonLatDeg(l, b));
      const [l2, b2] = lonLatDeg(galacticFromEquatorial(eq));
      expect(((l2 - l + 540) % 360) - 180).toBeCloseTo(0, 9);
      expect(b2).toBeCloseTo(b, 9);
    }
  });

  it("VN-SCN-007: the rotation keeps vectors unit length", () => {
    const g = galacticFromEquatorial(unitFromRaDec(101.2872, -16.7161));
    expect(Math.hypot(g[0]!, g[1]!, g[2]!)).toBeCloseTo(1, 12);
  });
});
