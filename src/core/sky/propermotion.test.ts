import { describe, expect, it } from "vitest";
import { eclipticFromEquatorial } from "../frames.ts";
import { STAR_STRIDE } from "./stars.ts";
import {
  DEEP_YEARS_MAX,
  anchorVertices,
  moveVertices,
  propagate,
  spaceMotion,
  starsAtEpoch,
  yearsFromTdb,
} from "./propermotion.ts";
import { unitFromRaDec } from "./stars.ts";

const ARCSEC = Math.PI / 180 / 3600;
const LY_PER_PC = 3.261563777;

// Barnard's Star, Gaia DR3 4472832130942575872 (epoch J2016.0): ra 269.44850252, dec 4.73942005 deg, pmra -801.551,
// pmdec 10362.394 mas/yr, parallax 546.9759 mas; radial velocity -110.11 km/s (Gaia DR3, Katz et al. 2023).
const BARNARD = { ra: 269.44850252, dec: 4.73942005, pmra: -0.801551, pmdec: 10.362394, plx: 0.5469759, rv: -110.11 };

function barnard(): { u: Float64Array; w: Float64Array } {
  const u = new Float64Array(3);
  const w = new Float64Array(3);
  spaceMotion(BARNARD.ra, BARNARD.dec, BARNARD.pmra, BARNARD.pmdec, BARNARD.plx, BARNARD.rv, u, w);
  return { u, w };
}

const sep = (a: Float64Array, b: Float64Array) =>
  Math.atan2(
    Math.hypot(a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!),
    a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!,
  );

describe("deep-time sky (VN-SCN-023)", () => {
  it("VN-SCN-023: Barnard's Star moves 10.4 arcseconds a year, mostly north", () => {
    const { u, w } = barnard();
    const d = new Float64Array(3);
    propagate(u, w, 1, d);
    expect(sep(u, d) / ARCSEC).toBeCloseTo(10.39, 2);
    // in the ecliptic frame: its declination grows
    const eqU = unitFromRaDec(BARNARD.ra, BARNARD.dec);
    const eqD = unitFromRaDec(BARNARD.ra, BARNARD.dec + 10.36 / 3600);
    const eclD = eclipticFromEquatorial(eqD, new Float64Array(3));
    expect(sep(d, eclD) / ARCSEC).toBeLessThan(1);
    expect(sep(u, eclipticFromEquatorial(eqU, new Float64Array(3))) / ARCSEC).toBeLessThan(1e-6);
  });

  it("VN-SCN-023: 1,000 years on Barnard's Star is 10,393 arcsec plus its perspective acceleration away", () => {
    const { u, w } = barnard();
    const d = new Float64Array(3);
    const f = propagate(u, w, 1000, d);
    // Linear motion alone gives 10.3933 x 1000 arcsec. Its secular acceleration, 1.2 mas/yr^2 (Dravins, Lindegren
    // and Madsen 1999, A&A 348 1040, table 1: 1.285 mas/yr^2) adds about 0.5 a t^2 = 640 arcsec.
    const moved = sep(u, d) / ARCSEC;
    expect(moved).toBeGreaterThan(10393 + 0.5 * 1.2e-3 * 1e6);
    expect(moved).toBeLessThan(10393 + 0.5 * 1.35e-3 * 1e6);
    // it comes nearer: 110 km/s for 1,000 years is 0.113 pc of the 1.828
    expect(f).toBeCloseTo((1 / BARNARD.plx - 0.1126) * BARNARD.plx, 2);
  });

  it("VN-SCN-023: Barnard's Star passes nearest about 11,800 CE at 3.75 light years (Matthews 1994; Wikipedia)", () => {
    const { u, w } = barnard();
    const d = new Float64Array(3);
    let best = { f: Infinity, t: 0 };
    for (let t = 0; t <= 20_000; t += 10) {
      const f = propagate(u, w, t, d);
      if (f < best.f) best = { f, t };
    }
    expect(Math.abs(2016 + best.t - 11_800)).toBeLessThan(200);
    expect(Math.abs((best.f / BARNARD.plx) * LY_PER_PC - 3.75)).toBeLessThan(0.05);
  });

  it("VN-SCN-023: without a parallax the star keeps its proper motion on a great circle and never dims", () => {
    const u = new Float64Array(3);
    const w = new Float64Array(3);
    spaceMotion(10, 20, 0.5, 0, NaN, -50, u, w);
    const d = new Float64Array(3);
    expect(propagate(u, w, 1, d)).toBeCloseTo(1, 9);
    expect(sep(u, d) / ARCSEC).toBeCloseTo(0.5, 6);
    expect(propagate(u, w, DEEP_YEARS_MAX, d)).toBeGreaterThanOrEqual(1);
  });

  it("VN-SCN-023: a star set at an epoch: directions and magnitudes, 5 log10 of the distance ratio", () => {
    const { u, w } = barnard();
    const data = new Float32Array(2 * STAR_STRIDE);
    data.set([u[0]!, u[1]!, u[2]!, 9.5, 1.7, w[0]!, w[1]!, w[2]!], 0);
    data.set([0, 0, 1, 2, 0, 0, 0, 0], STAR_STRIDE);
    const dir = new Float64Array(6);
    const mag = new Float32Array(2);
    starsAtEpoch({ count: 2, data }, 0, dir, mag);
    expect(mag[0]).toBeCloseTo(9.5, 5);
    starsAtEpoch({ count: 2, data }, 1000, dir, mag);
    const f = propagate(u, w, 1000, new Float64Array(3));
    expect(mag[0]).toBeCloseTo(9.5 + 5 * Math.log10(f), 4);
    expect(mag[1]).toBe(2);
    expect(Array.from(dir.subarray(3))).toEqual([0, 0, 1]);
  });

  it("VN-SCN-023: constellation figures follow their stars", () => {
    const { u, w } = barnard();
    const data = new Float32Array(2 * STAR_STRIDE);
    data.set([u[0]!, u[1]!, u[2]!, 9.5, 1.7, w[0]!, w[1]!, w[2]!], 0);
    data.set([0, 0, 1, 2, 0, 0, 0, 0], STAR_STRIDE);
    const set = { count: 2, data };
    // a segment from 0.05 deg off Barnard's Star to the pole star of this toy set, and one vertex far from any
    const off = new Float64Array(3);
    eclipticFromEquatorial(unitFromRaDec(BARNARD.ra + 0.05, BARNARD.dec), off);
    const seg = Float64Array.from([...off, 0, 0, 1, 1, 0, 0, 0, 0, 1]);
    const anchors = anchorVertices(seg, set, 0.2);
    expect(Array.from(anchors)).toEqual([0, 1, -1, 1]);
    const out = new Float64Array(seg.length);
    moveVertices(seg, anchors, set, 0, out);
    for (let i = 0; i < seg.length; i++) expect(out[i]).toBeCloseTo(seg[i]!, 6);
    moveVertices(seg, anchors, set, 1000, out);
    const star = new Float64Array(3);
    propagate(u, w, 1000, star);
    // the vertex keeps its 0.05 deg offset from the star as it moves (within float32 storage)
    expect(Math.abs(sep(out.subarray(0, 3), star) - sep(off, u)) / ARCSEC).toBeLessThan(0.5);
    expect(sep(out.subarray(0, 3), off) / ARCSEC).toBeGreaterThan(10_000);
    expect(Array.from(out.subarray(6, 9))).toEqual([1, 0, 0]);
  });

  it("VN-SCN-023: the epoch in years since J2000 from TDB seconds plus the deep-time offset", () => {
    expect(yearsFromTdb(0, 0)).toBe(0);
    expect(yearsFromTdb(36_525 * 86_400, 0)).toBeCloseTo(100, 12);
    expect(yearsFromTdb(0, 50_000)).toBe(50_000);
    expect(yearsFromTdb(0, 1e6)).toBe(DEEP_YEARS_MAX);
    expect(yearsFromTdb(0, -1e6)).toBe(-DEEP_YEARS_MAX);
  });
});
