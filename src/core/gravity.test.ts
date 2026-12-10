import { describe, expect, it } from "vitest";
import { AU_KM, BODIES } from "./constants";
import {
  collinearPoints,
  HILL_BODIES,
  hillRadius,
  LAGRANGE_PAIRS,
  lagrangePoints,
  sphereOfInfluence,
  hillSigned,
  scanCrossings,
  whereabouts,
} from "./gravity";

const GM = (id: keyof typeof BODIES) => BODIES[id].gmKm3S2;

describe("Lagrange points", () => {
  // Earth-Moon circular restricted three-body problem, mass ratio 0.012150585609624: the collinear points' distances
  // from the barycentre in units of the separation, as published (Grebow 2006, Purdue MSc thesis, Table 2.1;
  // the same values in Koon, Lo, Marsden and Ross 2011, section 2.5).
  it("VN-SCN-011: the collinear points match the published Earth-Moon values within 1e-6", () => {
    const [l1, l2, l3] = collinearPoints(0.012150585609624);
    expect(Math.abs(l1 - 0.836915121)).toBeLessThan(1e-6);
    expect(Math.abs(l2 - 1.155682169)).toBeLessThan(1e-6);
    expect(Math.abs(l3 - -1.005062645)).toBeLessThan(1e-6);
  });

  it("VN-SCN-011: points from the pair's states, L4 and L5 equilateral in the orbital plane", () => {
    // an Earth-Moon-like pair in a tilted plane: primary at rest at the origin, secondary 384,400 km along x moving
    // along y and z (so the orbital plane contains x and (0, 1, 1))
    const d = 384_400;
    const mu = 0.012150585609624;
    const p = [0, 0, 0, 0, 0, 0];
    const s = [d, 0, 0, 0, 0.7, 0.7];
    const out = new Float64Array(15);
    lagrangePoints(p, s, mu, out);
    const [x1, x2, x3] = collinearPoints(mu);
    const bx = mu * d;
    // the barycentre is mu d from the primary; the collinear points lie on the x axis
    expect(out[0]! - (bx + x1 * d)).toBeCloseTo(0, 6);
    expect(out[3]! - (bx + x2 * d)).toBeCloseTo(0, 6);
    expect(out[6]! - (bx + x3 * d)).toBeCloseTo(0, 6);
    for (const k of [1, 2, 4, 5, 7, 8]) expect(out[k]).toBeCloseTo(0, 6);
    // L4 and L5: one separation from both bodies, in the plane, L4 ahead (along the secondary's motion)
    for (const o of [9, 12]) {
      const l = [out[o]!, out[o + 1]!, out[o + 2]!];
      expect(Math.hypot(l[0]!, l[1]!, l[2]!)).toBeCloseTo(d, 3);
      expect(Math.hypot(l[0]! - d, l[1]!, l[2]!)).toBeCloseTo(d, 3);
      expect(l[1]! - l[2]!).toBeCloseTo(0, 6);
    }
    expect(out[10]).toBeGreaterThan(0);
    expect(out[13]).toBeLessThan(0);
  });

  it("VN-SCN-011: the pairs: Sun-Earth L1 about 1.5 million km sunward of Earth", () => {
    expect(LAGRANGE_PAIRS.map((p) => p.name)).toEqual(["Sun-Earth", "Earth-Moon", "Sun-Jupiter"]);
    expect(LAGRANGE_PAIRS[2]!.points).toEqual([4, 5]);
    const se = LAGRANGE_PAIRS[0]!;
    const [x1, x2] = collinearPoints(se.mu);
    // NASA: L1 and L2 are about 1.5 million km from Earth
    expect((1 - se.mu - x1) * AU_KM).toBeGreaterThan(1.48e6);
    expect((1 - se.mu - x1) * AU_KM).toBeLessThan(1.5e6);
    expect((x2 - 1 + se.mu) * AU_KM).toBeGreaterThan(1.49e6);
    expect((x2 - 1 + se.mu) * AU_KM).toBeLessThan(1.52e6);
  });
});

describe("Hill spheres and spheres of influence", () => {
  // Curtis, Orbital Mechanics for Engineering Students, 4th ed. (2020), Table 8.1, at the mean distances of its Table A.1
  it("VN-INF-013: spheres of influence match Curtis Table 8.1 within 2 percent", () => {
    const soi = (r: number, m: number, M: number, ref: number) =>
      expect(Math.abs(sphereOfInfluence(r, m, M) / ref - 1)).toBeLessThan(0.02);
    soi(227.9e6, GM(499), GM(10), 577_000);
    soi(149.6e6, GM(399), GM(10), 925_000);
    soi(778.6e6, GM(599), GM(10), 48.2e6);
    soi(384.4e3, GM(301), GM(399), 66_100);
  });

  it("VN-INF-013: Hill radius r (m / 3M)^(1/3); Earth's about 1.5 million km", () => {
    expect(hillRadius(3, 3, 1)).toBeCloseTo(3, 12);
    const earth = hillRadius(AU_KM, GM(399), GM(10));
    expect(earth).toBeGreaterThan(1.49e6);
    expect(earth).toBeLessThan(1.51e6);
    expect(HILL_BODIES.map((b) => b.id)).toEqual([199, 299, 399, 301, 499, 599, 699, 799, 899]);
    expect(HILL_BODIES.find((b) => b.id === 301)!.primary).toBe(399);
  });
});

describe("whereabouts", () => {
  // Sun at rest; Earth 1 AU along x moving along y; the Moon 384,400 km beyond it; Jupiter 5.2 AU the other way
  const states: Record<number, number[]> = {
    10: [0, 0, 0, 0, 0, 0],
    399: [AU_KM, 0, 0, 0, 29.78, 0],
    301: [AU_KM + 384_400, 0, 0, 0, 30.8, 0],
    599: [-5.2 * AU_KM, 0, 0, 0, -13.06, 0],
  };
  const at = (id: number) => states[id] ?? null;

  it("VN-INF-013: the smallest Hill sphere an object is inside", () => {
    expect(whereabouts([AU_KM - 200_000, 0, 0], at).inside).toBe(399);
    expect(whereabouts([AU_KM + 384_400, 10_000, 0], at).inside).toBe(301);
    expect(whereabouts([2 * AU_KM, 0, 0], at).inside).toBeNull();
  });

  it("VN-INF-013: the nearest Lagrange point, when nearer to it than to either body of its pair", () => {
    const l = new Float64Array(15);
    const p = LAGRANGE_PAIRS[0]!;
    const emb =
      (BODIES[399].gmKm3S2 * AU_KM + BODIES[301].gmKm3S2 * (AU_KM + 384_400)) /
      (BODIES[399].gmKm3S2 + BODIES[301].gmKm3S2);
    lagrangePoints(states[10]!, [emb, 0, 0, 0, 29.8, 0], p.mu, l);
    // 100,000 km from Sun-Earth L2, as a halo orbiter is: outside Earth's Hill sphere, near L2
    const w = whereabouts([l[3]! + 100_000, 0, 0], at);
    expect(w.inside).toBeNull();
    expect(w.lagrange?.pair).toBe("Sun-Earth");
    expect(w.lagrange?.point).toBe(2);
    expect(w.lagrange!.km).toBeCloseTo(100_000, -3);
    // Earth's own position is nearer Earth than any point
    expect(whereabouts([AU_KM + 7000, 0, 0], at).lagrange).toBeNull();
    // ahead of Jupiter by 60 degrees: Sun-Jupiter L4
    const a = 5.2 * AU_KM;
    const w4 = whereabouts([-a / 2, -a * (Math.sqrt(3) / 2), 0], at);
    expect(w4.lagrange?.pair).toBe("Sun-Jupiter");
    expect(w4.lagrange?.point).toBe(4);
  });

  it("nothing known without the bodies' states", () => {
    expect(whereabouts([0, 0, 0], () => null)).toEqual({ inside: null, lagrange: null });
  });
});

describe("Hill sphere crossings", () => {
  // Static Sun, Earth and Moon (zero velocities); a craft on a straight line at constant speed past one of them.
  const bodies: Record<number, number[]> = {
    10: [0, 0, 0, 0, 0, 0],
    399: [AU_KM, 0, 0, 0, 0, 0],
    301: [AU_KM + 384_400, 0, 0, 0, 0, 0],
  };
  const stateOf = (id: number) => bodies[id] ?? null;
  /** A craft passing `centre` at `miss` km (along z) at `t0`, moving along y at `v` km/s. */
  const flyby = (centre: number[], miss: number, v: number, t0: number) => async (t: number) => {
    const craft = [centre[0]!, v * (t - t0), centre[2]! + miss, 0, v, 0];
    return hillSigned(craft, stateOf);
  };

  it("VN-INF-014: entry and exit of Earth's Hill sphere to the minute", async () => {
    const R = hillRadius(AU_KM, BODIES[399].gmKm3S2, BODIES[10].gmKm3S2);
    const miss = 500_000;
    const v = 3;
    const t0 = 10 * 86400;
    const half = Math.sqrt(R * R - miss * miss) / v;
    const scan = await scanCrossings(flyby(bodies[399]!, miss, v, t0), 0, 20 * 86400);
    expect(scan.startInside).toEqual([]);
    expect(scan.crossings.map((c) => [c.body, c.entering])).toEqual([
      [399, true],
      [399, false],
    ]);
    expect(Math.abs(scan.crossings[0]!.t - (t0 - half))).toBeLessThan(60);
    expect(Math.abs(scan.crossings[1]!.t - (t0 + half))).toBeLessThan(60);
  });

  it("VN-INF-014: a pass through the Moon's Hill sphere lasting hours is not missed between daily samples", async () => {
    const R = hillRadius(384_400, BODIES[301].gmKm3S2, BODIES[399].gmKm3S2);
    const miss = 20_000;
    const v = 10;
    const t0 = 5.5 * 86400;
    const half = Math.sqrt(R * R - miss * miss) / v; // about 1.6 hours
    expect(half).toBeLessThan(2 * 3600);
    const scan = await scanCrossings(flyby(bodies[301]!, miss, v, t0), 0, 11 * 86400);
    const moon = scan.crossings.filter((c) => c.body === 301);
    expect(moon.map((c) => c.entering)).toEqual([true, false]);
    expect(Math.abs(moon[0]!.t - (t0 - half))).toBeLessThan(60);
    expect(Math.abs(moon[1]!.t - (t0 + half))).toBeLessThan(60);
    // the Moon's sphere lies inside Earth's: Earth's is entered before and left after
    const earth = scan.crossings.filter((c) => c.body === 399);
    expect(earth.map((c) => c.entering)).toEqual([true, false]);
    expect(earth[0]!.t).toBeLessThan(moon[0]!.t);
    expect(earth[1]!.t).toBeGreaterThan(moon[1]!.t);
    expect(scan.crossings.map((c) => c.t)).toEqual([...scan.crossings.map((c) => c.t)].sort((a, b) => a - b));
  });

  it("VN-INF-014: a gap in the data restarts the scan after it", async () => {
    const inner = flyby(bodies[399]!, 0, 3, 10 * 86400);
    const gappy = async (t: number) => (t > 2 * 86400 && t < 18 * 86400 ? null : inner(t));
    const scan = await scanCrossings(gappy, 0, 20 * 86400);
    expect(scan.crossings).toEqual([]);
  });
});
