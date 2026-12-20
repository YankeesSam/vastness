import { describe, expect, it } from "vitest";
import {
  BOW_SHOCK_THETA_MAX,
  beltOutline,
  bowShockProfile,
  bowShockRadius,
  dipoleAxis,
  dynamicPressure,
  JUPITER_ALPHA,
  JUPITER_STANDOFF,
  jupiterMagnetopauseProfile,
  magnetopauseProfile,
  magnetopauseRadius,
  magnetosphereOf,
  VAN_ALLEN,
} from "./magnetosphere";
import type { SolarWindHour } from "./types";

// T-267 (VN-SCN-020): Earth's magnetopause (Shue et al. 1998, JGR 103, 17691) and bow shock from the measured solar
// wind. References: the requirement's quiet case (5 cm^-3, 400 km/s, Bz 0: standoff about 11 Earth radii), the
// 2024-05-10 storm's main phase (densities 20-60 cm^-3, speeds 700-900 km/s, Bz -20 to -50 nT at L1 in the OMNI and
// SWPC records: standoff inside 7), and the average subsolar bow shock near 13-15 Earth radii (Fairfield 1971 14.6;
// Farris et al. 1991 13.7).

const hour = (density: number | null, speed: number | null, bz: number | null, bt: number | null): SolarWindHour => ({
  t: "2024-05-10T20:00Z",
  density,
  speed,
  bz,
  bt,
  minutes: 60,
  source: "DSCOVR",
});

describe("magnetosphere (VN-SCN-020)", () => {
  it("VN-SCN-020: dynamic pressure of 5 protons per cm3 at 400 km/s is about 1.3 nPa", () => {
    expect(dynamicPressure(5, 400)).toBeCloseTo(1.338, 2);
  });

  it("VN-SCN-020: quiet wind (5 cm^-3, 400 km/s, Bz 0) puts the magnetopause about 11 Earth radii out", () => {
    const r0 = magnetopauseRadius(dynamicPressure(5, 400), 0, 0);
    expect(r0).toBeGreaterThan(10.5);
    expect(r0).toBeLessThan(11.5);
  });

  it("VN-SCN-020: the 2024-05-10 storm's main-phase wind pushes the magnetopause inside 7 Earth radii", () => {
    for (const n of [20, 40, 60])
      for (const v of [700, 800, 900])
        for (const bz of [-20, -35, -50]) expect(magnetopauseRadius(dynamicPressure(n, v), bz, 0)).toBeLessThan(7);
  });

  it("VN-SCN-020: the magnetopause flares tailward: r(90 deg) = r0 * 2^alpha, wider than r0", () => {
    const p = dynamicPressure(5, 400);
    const r0 = magnetopauseRadius(p, 0, 0);
    const alpha = (0.58 - 0.007 * 0) * (1 + 0.024 * Math.log(p));
    expect(magnetopauseRadius(p, 0, Math.PI / 2)).toBeCloseTo(r0 * 2 ** alpha, 10);
    expect(magnetopauseRadius(p, 0, Math.PI / 2)).toBeGreaterThan(1.3 * r0);
  });

  it("VN-SCN-020: the bow shock stands about 13-15 Earth radii out in quiet wind, outside the magnetopause", () => {
    const m = magnetosphereOf(hour(5, 400, 0, 5))!;
    expect(m.bowShock).toBeGreaterThan(13);
    expect(m.bowShock).toBeLessThan(15.5);
    expect(m.bowShock).toBeGreaterThan(m.standoff);
    expect(bowShockRadius(m.bowShock, Math.PI / 2)).toBeGreaterThan(m.bowShock * 1.5);
  });

  it("VN-SCN-020: an hour without density or speed gives no magnetopause; a missing Bz or Bt is taken as nominal", () => {
    expect(magnetosphereOf(hour(null, 400, 0, 5))).toBeNull();
    expect(magnetosphereOf(hour(5, null, 0, 5))).toBeNull();
    expect(magnetosphereOf(null)).toBeNull();
    const m = magnetosphereOf(hour(5, 400, null, null))!;
    expect(m.standoff).toBeCloseTo(magnetopauseRadius(dynamicPressure(5, 400), 0, 0), 10);
    expect(m.nominal).toEqual(["bz", "bt"]);
  });
});

describe("magnetosphere shapes (T-268, VN-SCN-020)", () => {
  const quiet = magnetosphereOf(hour(5, 400, 0, 5))!;

  it("VN-SCN-020: the magnetopause profile starts at the standoff on the Sun line and flares to the tail", () => {
    const p = magnetopauseProfile(quiet, 30);
    expect(p.length).toBe(62);
    expect(p[0]).toBeCloseTo(0, 12);
    expect(p[1]).toBeCloseTo(quiet.standoff, 10);
    const i90 = 18; // 90 deg of 150 over 30 steps
    expect(p[2 * i90 + 1]).toBeCloseTo(0, 10);
    expect(p[2 * i90]).toBeCloseTo(magnetopauseRadius(quiet.dp, quiet.bz, Math.PI / 2), 10);
    expect(p[61]).toBeLessThan(-quiet.standoff); // tailward
  });

  it("VN-SCN-020: the bow shock profile lies outside the magnetopause at every angle it is drawn", () => {
    const n = 26;
    const bs = bowShockProfile(quiet, n)!;
    expect(bs[1]).toBeCloseTo(quiet.bowShock, 10);
    for (let i = 0; i <= n; i++) {
      const th = (BOW_SHOCK_THETA_MAX * i) / n;
      expect(Math.hypot(bs[2 * i]!, bs[2 * i + 1]!)).toBeGreaterThan(magnetopauseRadius(quiet.dp, quiet.bz, th));
    }
    expect(bowShockProfile({ ...quiet, bowShock: Infinity }, n)).toBeNull();
  });

  it("VN-SCN-020: the Van Allen belts sit at their usual L-shells along dipole field lines, the slot between", () => {
    for (const { lIn, lOut } of [VAN_ALLEN.inner, VAN_ALLEN.outer]) {
      const o = beltOutline(lIn, lOut, 21);
      expect(o.length).toBe(84);
      expect(Math.hypot(o[20]!, o[21]!)).toBeCloseTo(lOut, 10); // equator of the outer line
      expect(Math.hypot(o[62]!, o[63]!)).toBeCloseTo(lIn, 10); // equator of the inner line
      // every point on the outer line satisfies r = L cos^2(lat)
      for (let i = 0; i < 21; i++) {
        const r = Math.hypot(o[2 * i]!, o[2 * i + 1]!);
        const lat = Math.asin(o[2 * i + 1]! / r);
        expect(r).toBeCloseTo(lOut * Math.cos(lat) ** 2, 10);
      }
      // the ends of the outer line come down to radius lIn
      expect(Math.hypot(o[0]!, o[1]!)).toBeCloseTo(lIn, 10);
    }
    expect(VAN_ALLEN.inner.lOut).toBeLessThan(VAN_ALLEN.outer.lIn); // the slot
    expect(VAN_ALLEN.inner.lIn * 6371 - 6371).toBeGreaterThan(1000); // inner belt from about 1,000 km up
  });

  it("VN-SCN-020: the dipole axis is tilted about 9 deg from the spin axis, toward northern Canada", () => {
    const a = dipoleAxis(new Float64Array(3));
    expect(Math.hypot(a[0]!, a[1]!, a[2]!)).toBeCloseTo(1, 12);
    expect((Math.acos(a[2]!) * 180) / Math.PI).toBeCloseTo(9.35, 2);
    expect(a[1]).toBeLessThan(0); // west longitude
  });

  it("VN-SCN-020: Jupiter's magnetopause to scale, standoff 45 to 100 Jupiter radii", () => {
    expect(JUPITER_STANDOFF.compressed).toBe(45);
    expect(JUPITER_STANDOFF.expanded).toBe(100);
    for (const r0 of [45, 100]) {
      const p = jupiterMagnetopauseProfile(r0, 30);
      expect(p[1]).toBeCloseTo(r0, 10);
      expect(p[2 * 18]).toBeCloseTo(r0 * 2 ** JUPITER_ALPHA, 10);
    }
  });
});
