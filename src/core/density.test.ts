import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { AIRS, airDensity, baseDensity, emptiness, formatCount, INTERSTELLAR, SEA_LEVEL_AIR } from "./density";
import { NOSE } from "./heliosphere";

// T-293 (VN-INF-026): the emptiness meter.

const at = (au: number) => ({ sun: NOSE.map((x) => x * au * AU_KM), air: null, heightKm: 0, windL1: null });
const earth = AIRS.find((a) => a.id === 399)!;

describe("emptiness", () => {
  it("VN-INF-026: air at sea level is about 2.5e19 molecules per cm3, and thins by e per scale height", () => {
    expect(Math.abs(baseDensity(earth) / SEA_LEVEL_AIR - 1)).toBeLessThan(0.03);
    expect(airDensity(earth, 8.5) / baseDensity(earth)).toBeCloseTo(Math.exp(-1), 12);
    expect(emptiness({ ...at(1), air: earth, heightKm: 0 }).medium).toBe("air");
    // high above, the wind is all there is
    expect(emptiness({ ...at(1), air: earth, heightKm: 2000 })).toEqual(emptiness(at(1)));
  });

  it("VN-INF-026: the measured wind scaled from L1 as 1/r^2", () => {
    const near = emptiness({ ...at(1), windL1: 8 });
    const far = emptiness({ ...at(10), windL1: 8 });
    expect(near.medium).toBe("wind");
    expect(near.perCm3 / far.perCm3).toBeCloseTo(100, 9);
    expect(emptiness({ ...at(0.99), windL1: 8 }).perCm3).toBeCloseTo(8, 9);
    expect(emptiness(at(0.05)).medium).toBe("corona");
  });

  it("VN-INF-026: about 0.1 per cm3 past the heliopause", () => {
    expect(emptiness(at(119)).medium).toBe("wind");
    expect(emptiness(at(121))).toEqual({ perCm3: INTERSTELLAR, medium: "interstellar" });
  });

  it("VN-INF-026: numbers to two figures", () => {
    expect([2.5e19, 5.12, 0.00523, 0.1, 1234].map(formatCount)).toEqual([
      "2.5 × 10¹⁹",
      "5.1",
      "0.0052",
      "0.1",
      "1,200",
    ]);
  });
});
