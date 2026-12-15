import { describe, expect, it } from "vitest";
import { NEIGHBOURS } from "../neighbours";
import {
  eclipticLatitudeDeg,
  inTransitZone,
  TRANSIT_HALF_WIDTH_DEG,
  transitZoneSegments,
  transitZoneStars,
} from "./transitzone";

// T-283 (VN-SCN-027): Kaltenegger and Faherty 2021 (Nature 594, 505): the zone is the Sun's angular radius from Earth
// (about 0.27 deg) either side of the ecliptic; Teegarden's Star enters it in about 29 years and Ross 128 left it about
// 900 years ago, so neither is inside now.

const DEG = Math.PI / 180;
const dir = (latDeg: number) => [Math.cos(latDeg * DEG), 0, Math.sin(latDeg * DEG)];

describe("transit zone", () => {
  it("VN-SCN-027: is the Sun's angular radius from 1 AU wide either side of the ecliptic, about 0.27 deg", () => {
    expect(TRANSIT_HALF_WIDTH_DEG).toBeCloseTo(0.2665, 3);
    expect(Math.abs(TRANSIT_HALF_WIDTH_DEG - 0.27)).toBeLessThan(0.005);
    expect(inTransitZone(dir(0.26))).toBe(true);
    expect(inTransitZone(dir(-0.26))).toBe(true);
    expect(inTransitZone(dir(0.28))).toBe(false);
    expect(eclipticLatitudeDeg([0, 3, 3])).toBeCloseTo(45, 12);
  });

  it("VN-SCN-027: marks the neighbour stars inside; Teegarden's Star and Ross 128 are outside now", () => {
    const inside = transitZoneStars();
    const names = inside.map((s) => s.star.name);
    expect(names).toContain("Wolf 359");
    expect(names).not.toContain("Teegarden's Star");
    expect(names).not.toContain("Ross 128");
    for (const s of inside) expect(Math.abs(s.latDeg)).toBeLessThanOrEqual(TRANSIT_HALF_WIDTH_DEG);
    // nearest first, each once
    expect(new Set(names).size).toBe(names.length);
    const teegarden = NEIGHBOURS.find((s) => s.name === "Teegarden's Star")!;
    expect(transitZoneStars([teegarden])).toEqual([]);
  });
});

describe("transit zone edges", () => {
  it("VN-SCN-027: two circles at plus and minus the half-width", () => {
    const s = transitZoneSegments(36);
    expect(s.length).toBe(2 * 36 * 6);
    for (let i = 0; i < s.length; i += 3) {
      expect(Math.abs(eclipticLatitudeDeg(s.subarray(i, i + 3)))).toBeCloseTo(TRANSIT_HALF_WIDTH_DEG, 9);
    }
  });
});
