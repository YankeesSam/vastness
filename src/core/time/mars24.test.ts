import { describe, expect, it } from "vitest";
import { formatHms, marsSeason, marsTime } from "./mars24";
import { tdbFromUtc } from "./scales";

// VN-INF-012: the worked examples of the NASA GISS Mars24 algorithm page (Allison and McEwen 2000), every value as
// the page prints it. 1 s of time is 1/3600 h.
const SECOND_H = 1 / 3600;

describe("Mars24", () => {
  it("VN-INF-012: example 1, 2000-01-06 00:00:00 UTC at 0 degrees longitude", () => {
    const m = marsTime(tdbFromUtc(2000, 1, 6, 0), 0);
    expect(m.lsDeg).toBeCloseTo(277.18758, 3);
    expect(m.eotDeg).toBeCloseTo(-5.18774, 3);
    expect(Math.abs(m.mstH - 23.99425)).toBeLessThan(SECOND_H);
    expect(Math.abs(m.lmstH - 23.99425)).toBeLessThan(SECOND_H);
    expect(Math.abs(m.ltstH - 23.6484)).toBeLessThan(SECOND_H);
    // MSD = 1075103.99425 h / 24
    expect(m.msd).toBeCloseTo(1075103.99425 / 24, 5);
  });

  it("VN-INF-012: example 2, Spirit's landing site at 2004-01-03 13:46:31 UTC (184.702 W = 175.298 E)", () => {
    const m = marsTime(tdbFromUtc(2004, 1, 3, 13 * 3600 + 46 * 60 + 31), 175.298);
    expect(m.lsDeg).toBeCloseTo(327.32416, 3);
    expect(m.eotDeg).toBeCloseTo(-12.77553, 3);
    expect(Math.abs(m.mstH - 13.16537)).toBeLessThan(SECOND_H);
    expect(Math.abs(m.lmstH - 0.8519)).toBeLessThan(SECOND_H);
    expect(Math.abs(m.ltstH - 0.00025)).toBeLessThan(SECOND_H); // local true midnight, as planned
  });

  it("VN-INF-012: times and seasons in words", () => {
    expect(formatHms(23.99425)).toBe("23:59:39");
    expect(formatHms(0.00025)).toBe("00:00:01");
    expect(formatHms(23.99999)).toBe("00:00:00");
    expect(marsSeason(10)).toBe("northern spring");
    expect(marsSeason(90)).toBe("northern summer");
    expect(marsSeason(200)).toBe("northern autumn");
    expect(marsSeason(327.3)).toBe("northern winter");
  });
});
