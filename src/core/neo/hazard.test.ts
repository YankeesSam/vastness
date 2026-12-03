import { describe, expect, it } from "vitest";
import { AU_KM } from "../constants";
import { fireballSizePx, latLonUnit, scoutOrbitPath } from "./hazard";

describe("impact hazard helpers (T-121)", () => {
  it("VN-EXT-019: fireball markers grow with impact energy, a step per decade, within bounds", () => {
    expect(fireballSizePx(0.01)).toBeCloseTo(2, 9);
    expect(fireballSizePx(1)).toBeCloseTo(5, 9);
    expect(fireballSizePx(440)).toBeGreaterThan(fireballSizePx(10)); // Chelyabinsk, 2013
    expect(fireballSizePx(1e6)).toBe(10);
    expect(fireballSizePx(1e-5)).toBe(2);
  });

  it("VN-EXT-019: latitude and east longitude to Earth's body-fixed axes (x prime meridian, z north)", () => {
    const v = new Float64Array(3);
    latLonUnit(0, 0, v);
    expect([...v].map((x) => Math.round(x * 1e12) / 1e12)).toEqual([1, 0, 0]);
    latLonUnit(0, 90, v);
    expect(v[1]).toBeCloseTo(1, 12);
    latLonUnit(-90, 10, v);
    expect(v[2]).toBeCloseTo(-1, 12);
  });

  it("VN-EXT-019: a Scout orbit as its ellipse in heliocentric ecliptic km, perihelion first", () => {
    const o = { epoch_jd_tdb: 0, tp_jd_tdb: 0, e: 0.5, q_au: 1, i_deg: 0, node_deg: 0, peri_deg: 0 };
    const p = scoutOrbitPath(o, 4);
    expect(p).not.toBeNull();
    expect(p![0]).toBeCloseTo(AU_KM, 3); // perihelion on +x
    expect(p![6]).toBeCloseTo(-3 * AU_KM, 3); // aphelion, a (1 + e) = 3 au
    const turned = scoutOrbitPath({ ...o, node_deg: 90, i_deg: 90 }, 4)!;
    expect(turned[1]).toBeCloseTo(AU_KM, 3); // node on +y
    expect(turned[5]).toBeCloseTo(Math.sqrt(3) * AU_KM, 3); // b = a sqrt(1 - e^2) along +z at E = 90 degrees
    expect(scoutOrbitPath({ ...o, e: 1.2 }, 4)).toBeNull(); // not a closed orbit: not drawn
  });
});
