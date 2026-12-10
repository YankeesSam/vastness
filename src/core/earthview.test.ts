import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { earthMagnitude, earthSeen, formatAngle } from "./earthview";

const DEG = Math.PI / 180;

describe("Earth from here", () => {
  // Mallama and Hilton 2018, Astronomy and Computing 25, 10, section 4.3: Earth seen from Venus at opposition on
  // 2038-01-04 at 0.265 AU is V = -6.91; at conjunction on 1992-06-14 at 1.736 AU, V = -2.76. Earth is near
  // perihelion (0.9833 AU) in January and near 1.0157 AU in mid June; the phase angle is near 0 in both.
  it("VN-INF-011: Earth's magnitude matches Mallama and Hilton's Venus examples", () => {
    expect(earthMagnitude(0.9833, 0.265, 0)).toBeCloseTo(-6.91, 2);
    expect(earthMagnitude(1.0157, 1.736, 0)).toBeCloseTo(-2.76, 2);
    // the phase curve (Eq. 5): at 90 degrees, -1.060e-3 x 90 + 2.054e-4 x 8100 = 1.5683 fainter
    expect(earthMagnitude(1, 1, 90) - earthMagnitude(1, 1, 0)).toBeCloseTo(1.5683, 4);
  });

  it("VN-INF-011: geometry from the Sun's, Earth's and the observer's positions", () => {
    const sun = [0, 0, 0];
    const earth = [AU_KM, 0, 0];
    // an observer 1 AU from Earth at right angles to the Sun-Earth line: phase 90, elongation 45 degrees
    const obs = [AU_KM, AU_KM, 0];
    const e = earthSeen(obs, earth, sun);
    expect(e.km).toBeCloseTo(AU_KM, 3);
    expect(e.phaseDeg).toBeCloseTo(90, 9);
    expect(e.elongationDeg).toBeCloseTo(45, 9);
    expect(e.magnitude).toBeCloseTo(earthMagnitude(1, 1, 90), 9);
    // Earth's mean radius 6371.0084 km (IAU WGCCRE 2015): from 384,400 km it spans 2 asin(6371.0084 / 384400) = 1.89932 degrees
    const fromMoon = earthSeen([AU_KM + 384_400, 0, 0], earth, sun);
    expect(fromMoon.diameterRad / DEG).toBeCloseTo(1.89932, 5);
    expect(fromMoon.phaseDeg).toBeCloseTo(180, 6); // the Moon on the far side sees Earth's night side
  });

  it("VN-INF-011: naked-eye limit is magnitude 6", () => {
    // from Neptune's distance (30 AU) on the far side of the Sun, Earth fully lit at 31 AU is still brighter than 6
    const seen = earthSeen([-30 * AU_KM, 0, 0], [AU_KM, 0, 0], [0, 0, 0]);
    expect(seen.phaseDeg).toBeCloseTo(0, 9);
    expect(seen.magnitude).toBeCloseTo(5 * Math.log10(31) - 3.99, 6);
    expect(seen.nakedEye).toBe(true);
    expect(seen.elongationDeg).toBeCloseTo(0, 9);
  });

  it("VN-INF-011: angles written in degrees, arcminutes or arcseconds", () => {
    expect(formatAngle(1.89932 * DEG)).toBe("1.90°");
    expect(formatAngle((12.34 / 60) * DEG)).toBe("12.3′");
    expect(formatAngle((0.4 / 3600) * DEG)).toBe("0.40″");
    expect(formatAngle((17.5 / 3600) * DEG)).toBe("17.5″");
  });
});
