import { describe, expect, it } from "vitest";
import { CLOUD, cloudDensity, cloudFan, EARTH_RING, earthRingDensity, planeNormal, venusRingDensity } from "./dust";

// T-289 (VN-SCN-032). References: Kelsall et al. 1998 (ApJ 508, 44), Table 1: n0 = 1.13e-7 per AU, alpha 1.34,
// beta 4.14, gamma 0.942, mu 0.189; the fan worked out by hand from its formula.

/** A point in a plane at distance r, on its ascending node. */
const onNode = (nodeDeg: number, r: number) => [
  r * Math.cos((nodeDeg * Math.PI) / 180),
  r * Math.sin((nodeDeg * Math.PI) / 180),
  0,
];

describe("interplanetary dust (T-289)", () => {
  it("VN-SCN-032: the Kelsall cloud at 1 AU in its plane is 1.13e-7 per AU, thinning as r^-1.34", () => {
    const at = (r: number) => onNode(77.657956, r).map((x, i) => x + CLOUD.centre[i]!);
    expect(cloudDensity(at(1)) / 1.13e-7).toBeCloseTo(1, 1);
    expect(cloudDensity(at(1))).toBeCloseTo(1.1344e-7, 10);
    expect(cloudDensity(at(2)) / cloudDensity(at(1))).toBeCloseTo(2 ** -1.337, 3);
  });

  it("VN-SCN-032: 30 degrees off the plane the cloud is at 17% (zeta 0.5: exp(-4.1415 x 0.40563^0.94206))", () => {
    expect(cloudFan(0)).toBe(1);
    expect(cloudFan(0.5)).toBeCloseTo(0.1703, 3);
    expect(cloudFan(0.1887)).toBeCloseTo(cloudFan(0.18875), 3); // the two parts meet
  });

  it("VN-SCN-032: Earth's ring peaks just outside its orbit, a sixth of the cloud, with a clump trailing Earth", () => {
    const lon = (22.27898 * Math.PI) / 180;
    const p = onNode(22.27898, EARTH_RING.r);
    const far = earthRingDensity(p, lon + Math.PI);
    expect(far / 1.13e-7).toBeCloseTo(0.16, 2);
    // Earth 10 degrees ahead of the point: the point is in the clump; Earth 10 degrees behind it: hardly
    const trailing = earthRingDensity(p, lon + (10 * Math.PI) / 180);
    const leading = earthRingDensity(p, lon - (10 * Math.PI) / 180);
    expect(trailing).toBeGreaterThan(1.9 * far);
    expect(leading).toBeLessThan(1.1 * far);
    expect(earthRingDensity(onNode(22.27898, 0.9), lon + Math.PI)).toBeLessThan(1e-3 * far);
  });

  it("VN-SCN-032: Venus' ring adds a tenth to the cloud on its orbit, in its orbit's plane", () => {
    const p = onNode(76.68, 0.723);
    expect(venusRingDensity(p) / cloudDensity(p)).toBeCloseTo(0.1, 6);
    expect(venusRingDensity(onNode(76.68, 0.76))).toBe(0);
    // a quarter turn on, the orbit is 3.39 degrees up: 0.043 AU, more than half the ring's thickness off the ecliptic
    expect(venusRingDensity(onNode(166.68, 0.723))).toBe(0);
    const n = planeNormal(3.39471, 76.68);
    expect(Math.hypot(...n)).toBeCloseTo(1, 12);
  });
});
