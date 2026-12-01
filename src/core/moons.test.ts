import { describe, expect, it } from "vitest";
import { isMoon, MOON_PERIOD_DAYS, MOON_SHOWN_ORBITS, moonOrbitKm, moonParent, moonShown } from "./moons";

describe("major moons (T-114)", () => {
  it("VN-SCN-008: moons are the x01..x98 IDs of the planets, not the Moon or a planet", () => {
    expect([401, 501, 606, 705, 801, 901].every(isMoon)).toBe(true);
    expect([301, 399, 499, 599, 999, 10, -82, 20000001].some(isMoon)).toBe(false);
    expect([401, 504, 608, 705, 801, 901].map(moonParent)).toEqual([499, 599, 699, 799, 899, 999]);
  });

  it("VN-SCN-008: orbit sizes from the periods match JPL's mean semi-major axes within 1 %", () => {
    // ssd.jpl.nasa.gov/sats/elem
    const axes = { 401: 9375, 402: 23457, 501: 421800, 504: 1882700, 601: 186000, 606: 1221900, 705: 129900, 801: 354800, 901: 19600 }; // prettier-ignore
    for (const [id, a] of Object.entries(axes)) expect(Math.abs(moonOrbitKm(Number(id)) / a - 1)).toBeLessThan(0.01);
    expect(Object.keys(MOON_PERIOD_DAYS)).toHaveLength(20);
  });

  it("VN-SCN-008: shown near its planet with the layer on, or when picked", () => {
    const a = 421_800;
    expect(moonShown(true, false, MOON_SHOWN_ORBITS * a - 1, a)).toBe(true);
    expect(moonShown(true, false, MOON_SHOWN_ORBITS * a + 1, a)).toBe(false);
    expect(moonShown(false, false, a, a)).toBe(false);
    expect(moonShown(false, true, 1e9, a)).toBe(true);
  });
});
