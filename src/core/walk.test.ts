import { describe, expect, it } from "vitest";
import earthRef from "../../testdata/reference/399.json";
import neptuneRef from "../../testdata/reference/899.json";
import { AU_KM } from "./constants";
import { addFix, announcement, groundKm, passedStops, startWalk, WALK_PLANETS, walkStops, type Fix } from "./walk";

// T-253 (VN-UI-009): the solar-system walk. Neptune's distance from the Sun on the day shown becomes a walk of N km;
// each planet sits at its own distance that day on the same scale, and the GPS fixes add up the distance walked.

type Sample = { t: number; x: number; y: number; z: number };
const norm = (s: Sample) => Math.hypot(s.x, s.y, s.z);

/** A state function that puts each body at a fixed heliocentric position. */
function fixed(pos: Record<number, [number, number, number]>) {
  return (id: number, _t: number, out: Float64Array) => {
    const p = pos[id];
    if (!p) return false;
    out.set([p[0], p[1], p[2], 0, 0, 0]);
    return true;
  };
}

describe("solar-system walk", () => {
  it("VN-UI-009: Neptune's distance that day is the walk; the planets on the same scale (F2 Horizons states)", () => {
    const earth = earthRef.samples[0]! as Sample;
    const neptune = neptuneRef.samples[0]! as Sample;
    const stops = walkStops(fixed({ 399: [earth.x, earth.y, earth.z], 899: [neptune.x, neptune.y, neptune.z] }), 0, 5);
    expect(stops).not.toBeNull();
    const [e, n] = stops!;
    expect(n!.name).toBe("Neptune");
    expect(n!.walkM).toBeCloseTo(5000, 9);
    expect(n!.sunKm).toBeCloseTo(norm(neptune), 3);
    // Earth about 1 AU and Neptune about 30 AU: Earth near a thirtieth of the walk
    expect(e!.name).toBe("Earth");
    expect(e!.sunKm / AU_KM).toBeGreaterThan(0.98);
    expect(e!.sunKm / AU_KM).toBeLessThan(1.02);
    expect(e!.walkM).toBeCloseTo((5000 * norm(earth)) / norm(neptune), 6);
  });

  it("VN-UI-009: stops in walking order, the eight planets, none without Neptune", () => {
    expect(WALK_PLANETS).toEqual([199, 299, 399, 499, 599, 699, 799, 899]);
    const au = (a: number): [number, number, number] => [a * AU_KM, 0, 0];
    // Mars at its aphelion beyond Earth; Jupiter given ahead of Mars still comes after it
    const s = walkStops(fixed({ 599: au(5.2), 399: au(1), 499: au(1.666), 899: au(30) }), 0, 2)!;
    expect(s.map((x) => x.name)).toEqual(["Earth", "Mars", "Jupiter", "Neptune"]);
    expect(s[1]!.walkM).toBeCloseTo((2000 * 1.666) / 30, 9);
    expect(walkStops(fixed({ 399: au(1) }), 0, 5)).toBeNull();
  });

  it("VN-UI-009: ground distance between fixes on the IUGG mean Earth (one degree of latitude 111.195 km)", () => {
    expect(groundKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.195, 3);
    // a degree of longitude at 60 deg latitude is half that, nearly (great circle a little shorter)
    expect(groundKm({ lat: 60, lon: 0 }, { lat: 60, lon: 1 })).toBeCloseTo(55.597, 2);
    expect(groundKm({ lat: 10, lon: 20 }, { lat: 10, lon: 20 })).toBe(0);
  });

  it("VN-UI-009: distance walked adds up steps past the fixes' uncertainty, not GPS jitter or jumps", () => {
    const M = 1 / 111_195; // degrees of latitude per metre
    const fix = (m: number, s: number, accuracy = 5): Fix => ({ lat: 40 + m * M, lon: -74, accuracy, time: s * 1000 });
    let w = startWalk();
    // standing still with 3 m of jitter: nothing walked
    for (const [m, s] of [
      [0, 0],
      [3, 1],
      [-2, 2],
      [1, 3],
    ] as const)
      w = addFix(w, fix(m, s));
    expect(w.km).toBe(0);
    // 1.4 m/s for 100 s, a fix a second: about 140 m, counted in steps longer than the uncertainty
    for (let s = 1; s <= 100; s++) w = addFix(w, fix(1 + 1.4 * s, 3 + s));
    expect(w.km * 1000).toBeGreaterThan(130);
    expect(w.km * 1000).toBeLessThanOrEqual(141);
    const before = w.km;
    // a fix 300 m uncertain is ignored, and so is a jump of 2 km in one second
    w = addFix(w, fix(500, 104, 300));
    w = addFix(w, fix(2141, 105));
    expect(w.km).toBe(before);
  });

  it("VN-UI-009: planets passed and the words said as each one goes by", () => {
    const au = (a: number): [number, number, number] => [a * AU_KM, 0, 0];
    const s = walkStops(fixed({ 199: au(0.39), 399: au(1), 499: au(1.5), 899: au(30) }), 0, 3)!;
    expect(passedStops(s, 0.12).map((x) => x.name)).toEqual(["Mercury", "Earth"]);
    expect(passedStops(s, 0).map((x) => x.name)).toEqual([]);
    expect(announcement(s[1]!)).toBe("You have reached Earth: 1.00 AU from the Sun that day, 100 m along this walk.");
    expect(announcement(s[3]!)).toBe(
      "You have reached Neptune: 30.0 AU from the Sun that day, 3.00 km along this walk.",
    );
  });
});
