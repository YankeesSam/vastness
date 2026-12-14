import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { deltaVRows, escapeFrom, hohmann, lowerPerihelion, PLANET_AU } from "./deltav";

// T-292 (VN-INF-025): published values: escaping the Sun from Earth's orbit about 12.3 km/s and falling to the Sun's
// surface about 26.9 km/s (the requirement); the Earth-Mars Hohmann departure 2.94 km/s and arrival 2.65 km/s
// (H. D. Curtis, Orbital Mechanics for Engineering Students, ch. 8, the Earth-to-Mars Hohmann example: v_inf 2.943 and
// 2.648 km/s).

describe("delta-v", () => {
  it("VN-INF-025: escape from Earth's orbit is about 12.3 km/s; the Sun's surface about 26.9 km/s", () => {
    expect(escapeFrom(AU_KM)).toBeCloseTo(12.3, 1);
    expect(lowerPerihelion(AU_KM, 695_700)).toBeCloseTo(26.9, 1);
    const rows = deltaVRows();
    const sun = rows.find((r) => r.id === "sun")!;
    const esc = rows.find((r) => r.id === "escape")!;
    expect(sun.depart).toBeGreaterThan(2 * esc.depart);
  });

  it("VN-INF-025: the Hohmann transfer to Mars: 2.94 km/s from Earth's orbit and 2.65 km/s into Mars's (Curtis ch. 8)", () => {
    const h = hohmann(AU_KM, PLANET_AU[499]! * AU_KM);
    expect(Math.abs(h.depart - 2.943)).toBeLessThan(0.01);
    expect(Math.abs(h.arrive - 2.648)).toBeLessThan(0.01);
  });

  it("VN-INF-025: rows for the seven other planets, escape, Parker Solar Probe and the Sun, inner first", () => {
    const rows = deltaVRows();
    expect(rows.map((r) => r.label)).toEqual([
      "Mercury",
      "Venus",
      "Mars",
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
      "Leave the solar system",
      "Parker Solar Probe's orbit",
      "Reach the Sun's surface",
    ]);
    const parker = rows.find((r) => r.id === "parker")!;
    expect(parker.note).toMatch(/six flybys after it took off another 7\.\d km\/s/);
    // the departure burn for the outer planets approaches the escape burn
    expect(rows.find((r) => r.id === 899)!.depart).toBeLessThan(rows.find((r) => r.id === "escape")!.depart);
  });
});
