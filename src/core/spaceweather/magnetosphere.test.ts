import { describe, expect, it } from "vitest";
import { bowShockRadius, dynamicPressure, magnetopauseRadius, magnetosphereOf } from "./magnetosphere";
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
