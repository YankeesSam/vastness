import { describe, expect, it } from "vitest";
import { BUBBLE, eclipticFromGalactic, LIC_CENTRE, licEdge, licRadius, REGIONS, shell, YOUNG_CLUSTERS } from "./ism";
import { lonLatDeg, unitFromLonLatDeg } from "./sky/galactic";

// T-286 (VN-SCN-030). References: Linsky, Redfield and Tilipman 2019, Table 2 (each star's galactic longitude and
// latitude and the model's distance to the cloud's edge); Zucker et al. 2022, Extended Data Table 1 (l, b, d).

const STARS: [string, number, number, number][] = [
  ["Eta Cas A", 122.6, -5.1, 2.63],
  ["Epsilon Eri", 195.8, -48.1, 0.91],
  ["Tau Cet", 173.1, -73.4, 1.18],
  ["13 Per", 141.2, -9.6, 3.0],
  ["Alpha Aur", 162.6, 4.6, 2.5],
  ["HR 8", 111.3, -32.8, 2.51],
  ["Pi1 UMa", 150.6, 35.7, 1.96],
  ["Beta Cas", 117.5, -3.3, 2.42],
  ["Alpha Tri", 138.6, -31.4, 3.12],
  ["Chi1 Ori", 188.5, -2.7, 1.35],
  ["V471 Tau", 172.5, -27.9, 2.2],
  ["G191-B2B", 156.0, 7.1, 2.59],
  ["Feige 24", 166.0, -50.3, 1.67],
];

describe("the local interstellar medium (T-286)", () => {
  it("VN-SCN-030: the cloud's edge is where the paper's own table puts it", () => {
    // each table distance is a point; how far the surface is from it, measured from the cloud's centre (the line of
    // sight often meets the edge at a slant, where a small shift of the edge is a long way along the line)
    const off = STARS.map(([, l, b, pc]) => {
      const q = Array.from(unitFromLonLatDeg(l, b), (x, i) => x * pc - LIC_CENTRE[i]!);
      const r = Math.hypot(...q);
      return Math.abs(licRadius(q.map((x) => x / r)) - r);
    }).sort((a, b) => a - b);
    // The centre and amplitudes are printed rounded, so the table cannot be met exactly: half the stars come within
    // 0.2 pc and the worst (0.45) near the model's own median misfit to the measurements, 0.40 pc. Harmonics with the
    // other common sign convention miss by 0.5 pc on the median.
    expect(off[6]).toBeLessThan(0.2);
    expect(off.at(-1)).toBeLessThan(0.5);
  });

  it("VN-SCN-030: the Sun is at the cloud's edge, on the side of Sirius and Epsilon CMa", () => {
    const d = Math.hypot(...LIC_CENTRE);
    const r = licRadius(LIC_CENTRE.map((x) => -x / d));
    expect(Math.abs(r - d)).toBeLessThan(0.1);
    expect(licEdge(unitFromLonLatDeg(227.2, -8.9))).toBeLessThan(0.5); // Sirius: 0.24 in the table
  });

  it("VN-SCN-030: the clusters are where their longitude, latitude and distance put them, about the bubble", () => {
    for (const [name, l, b, d] of [
      ["L1495", 168.9, -15.8, 130],
      ["I North", 297.0, -14.8, 192],
      ["Rho Ophiuchi I", 353.1, 17.2, 138],
      ["on the cloud", 359.9, -16.7, 149],
    ] as const) {
      const c = YOUNG_CLUSTERS.find((x) => x.name === name)!;
      expect(Math.hypot(...c.at) / d).toBeCloseTo(1, 1);
      const [lon, lat] = lonLatDeg(c.at.map((x) => x / Math.hypot(...c.at)));
      expect(Math.abs(((lon - l + 540) % 360) - 180)).toBeLessThan(1);
      expect(Math.abs(lat - b)).toBeLessThan(1);
    }
    expect(REGIONS.map((r) => r.name)).toHaveLength(8);
    for (const r of REGIONS) {
      const off = Math.hypot(...r.at.map((x, i) => x - BUBBLE.centre[i]!));
      expect(off / BUBBLE.radiusPc, r.name).toBeGreaterThan(0.6);
      expect(off / BUBBLE.radiusPc, r.name).toBeLessThan(1.15);
    }
  });

  it("VN-SCN-030: the shells close, and galactic axes turn into ecliptic ones", () => {
    const m = shell(BUBBLE.centre, () => BUBBLE.radiusPc, 6, 8);
    expect(m.index).toHaveLength(6 * 6 * 8);
    expect(Math.max(...m.index)).toBe(m.positions.length / 3 - 1);
    // the north galactic pole: ecliptic longitude 180.02, latitude 29.81 (J2000)
    const [lon, lat] = lonLatDeg(eclipticFromGalactic([0, 0, 1], new Float64Array(3)));
    expect(lon).toBeCloseTo(180.02, 1);
    expect(lat).toBeCloseTo(29.81, 1);
  });
});
