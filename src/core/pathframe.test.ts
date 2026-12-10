import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BODIES } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { combineStates, LAGRANGE_PAIRS, lagrangePoints } from "./gravity";
import {
  frameAxes,
  intoFrame,
  outOfFrame,
  pathPoint,
  primaryOf,
  rotatingAxes,
  SUN,
  type PathFrame,
  type StateOf,
} from "./pathframe";
import { parseUtc } from "./time/scales";

// T-224: paths seen from a body (VN-SCN-014) and co-rotating with it (VN-SCN-015), on the shipped ephemeris (F3).
// References: Mars' 2024-25 stations and Venus' inferior conjunctions (US Naval Observatory / Sky & Telescope
// almanacs: Mars stationary 2024-12-07 and 2025-02-24; Venus inferior conjunctions 2025-03-22, 2026-10-24,
// 2028-06-01, 2030-01-06, 2031-08-11, 2033-03-20); JWST's halo orbit about Sun-Earth L2 (NASA: a halo of up to about
// 800,000 km about L2); CAPSTONE's near-rectilinear halo orbit (NASA: about 1,600 km over the Moon's north pole at
// its closest and about 70,000 km over the south pole at its farthest).

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const DAY = 86_400;
const DEG = 180 / Math.PI;

async function over(ids: number[], a: string, b: string, step: number) {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const t0 = parseUtc(a);
  const t1 = parseUtc(b);
  for (let t = t0; t <= t1 + 30 * DAY; t += 20 * DAY) await eph.load(t, ids);
  const ts: number[] = [];
  for (let t = t0; t <= t1; t += step) ts.push(t);
  const stateOf: StateOf = (id, t, out, o) => eph.state(id, t, out, o) === "ok";
  return { eph, ts, stateOf };
}

const point = (stateOf: StateOf, id: number, t: number, frame: PathFrame) => {
  const p = new Float64Array(3);
  expect(pathPoint(stateOf, id, t, frame, p)).toBe(true);
  return p;
};

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

describe("path frames, maths", () => {
  it("VN-SCN-015: the co-rotating axes are orthonormal, x from primary to centre, z along r x v", () => {
    const axes = new Float64Array(9);
    // centre 1 AU along +y moving in -x: x axis = +y, z = (r x v) = +z, y = z x x = -x
    expect(rotatingAxes([0, 0, 0, 0, 0, 0], [0, 1.5e8, 0, -30, 0, 0], axes)).toBe(true);
    expect([...axes].map((v) => Math.round(v) + 0)).toEqual([0, 1, 0, -1, 0, 0, 0, 0, 1]);
    expect(rotatingAxes([0, 0, 0, 0, 0, 0], [1, 0, 0, 1, 0, 0], axes)).toBe(false);
  });

  it("VN-SCN-014: outOfFrame undoes intoFrame about the centre, with and without axes", () => {
    const axes = new Float64Array(9);
    rotatingAxes([1, 2, 3, 0, 0, 0], [5e7, -1e8, 2e6, 20, 10, 0.5], axes);
    const v = new Float64Array(3);
    const back = new Float64Array(3);
    for (const a of [null, axes]) {
      intoFrame([7e7, 3e6, -4e5], [5e7, -1e8, 2e6], a, v);
      outOfFrame(v, [5e7, -1e8, 2e6], a, back);
      expect(Math.hypot(back[0]! - 7e7, back[1]! - 3e6, back[2]! + 4e5)).toBeLessThan(1e-6);
    }
  });

  it("VN-SCN-015: the Moon turns about Earth, a moon about its planet, a planet about the Sun", () => {
    expect(primaryOf(301)).toBe(399);
    expect(primaryOf(502)).toBe(599);
    expect(primaryOf(499)).toBe(SUN);
  });

  it("VN-SCN-014: no centre, no frame", () => {
    const so: StateOf = () => true;
    expect(pathPoint(so, 499, 0, { centre: null, rotating: false }, new Float64Array(3))).toBe(false);
    expect(frameAxes(so, { centre: null, rotating: true }, 0, new Float64Array(9))).toBe(false);
  });
});

describe("paths seen from Earth (VN-SCN-014)", () => {
  it("VN-SCN-014: Mars moves backwards between its stations of 2024-12-07 and 2025-02-24", async () => {
    const { ts, stateOf } = await over([499, 399], "2024-11-01T00:00:00Z", "2025-04-01T00:00:00Z", DAY);
    const frame = { centre: 399, rotating: false };
    const lon = (t: number) => {
      const p = point(stateOf, 499, t, frame);
      return Math.atan2(p[1]!, p[0]!) * DEG;
    };
    const stations: number[] = [];
    let back = false;
    for (let i = 1; i < ts.length; i++) {
      const r = wrap(lon(ts[i]!) - lon(ts[i - 1]!)) < 0;
      if (r !== back) stations.push(ts[i]!);
      back = r;
    }
    expect(stations).toHaveLength(2);
    // VN-SCN-014: within a day of the almanac's stations
    expect(Math.abs(stations[0]! - parseUtc("2024-12-07T12:00:00Z"))).toBeLessThan(1.5 * DAY);
    expect(Math.abs(stations[1]! - parseUtc("2025-02-24T12:00:00Z"))).toBeLessThan(1.5 * DAY);
  });

  it("VN-SCN-014: Venus' inferior conjunctions fall about 144 degrees apart and repeat after eight years", async () => {
    const { ts, stateOf } = await over([299, 399], "2025-01-01T00:00:00Z", "2033-06-01T00:00:00Z", 6 * 3600);
    const frame = { centre: 399, rotating: false };
    const found: { t: number; lon: number }[] = [];
    let d1 = Infinity;
    let d2 = Infinity;
    let l1 = 0;
    for (const t of ts) {
      const p = point(stateOf, 299, t, frame);
      const d = Math.hypot(p[0]!, p[1]!, p[2]!);
      if (d1 < d && d1 < d2) found.push({ t: t - 6 * 3600, lon: l1 });
      d2 = d1;
      d1 = d;
      l1 = Math.atan2(p[1]!, p[0]!) * DEG;
    }
    const almanac = ["2025-03-22", "2026-10-24", "2028-06-01", "2030-01-06", "2031-08-11", "2033-03-20"];
    expect(found).toHaveLength(almanac.length);
    found.forEach((c, i) => expect(Math.abs(c.t - parseUtc(`${almanac[i]}T12:00:00Z`))).toBeLessThan(1.5 * DAY));
    // each about 144 degrees back from the last (five petals in eight years), and the sixth near the first
    for (let i = 1; i < found.length; i++)
      expect(Math.abs(wrap(found[i]!.lon - found[i - 1]!.lon) + 144)).toBeLessThan(10);
    expect(Math.abs(wrap(found[5]!.lon - found[0]!.lon))).toBeLessThan(5);
  });
});

describe("co-rotating paths (VN-SCN-015)", () => {
  it("VN-SCN-015: seen from Earth turning with the Sun, JWST stays near L2; without turning it circles Earth", async () => {
    const { eph, ts, stateOf } = await over([-170, 399, 301], "2023-01-01T00:00:00Z", "2025-12-31T00:00:00Z", DAY);
    const pair = LAGRANGE_PAIRS[0]!;
    const sun = new Float64Array(6);
    const e = new Float64Array(12);
    const bary = new Float64Array(6);
    const L = new Float64Array(15);
    let fromL2 = 0;
    let inside = 0;
    const turns = new Set<number>();
    for (const t of ts) {
      const p = point(stateOf, -170, t, { centre: 399, rotating: true });
      // always on the far side of Earth from the Sun, 1.0 to 1.8 million km out
      if (p[0]! > 1.0e6 && p[0]! < 1.8e6) inside++;
      // and within 900,000 km of the Sun-Earth L2 point (Earth with the Moon, VN-SCN-011)
      eph.state(399, t, e, 0);
      eph.state(301, t, e, 6);
      combineStates(e, [0, 6], [BODIES[399].gmKm3S2, BODIES[301].gmKm3S2], bary);
      lagrangePoints(sun, bary, pair.mu, L);
      const j = new Float64Array(6);
      eph.state(-170, t, j);
      fromL2 = Math.max(fromL2, Math.hypot(j[0]! - L[3]!, j[1]! - L[4]!, j[2]! - L[5]!));
      const q = point(stateOf, -170, t, { centre: 399, rotating: false });
      turns.add(Math.floor((Math.atan2(q[1]!, q[0]!) * DEG + 180) / 30));
    }
    expect(inside).toBe(ts.length);
    expect(fromL2).toBeLessThan(900_000);
    // VN-SCN-014: the same path without turning sweeps all the way around Earth each year
    expect(turns.size).toBe(12);
  });

  it("VN-SCN-015: seen from the Moon turning with Earth, CAPSTONE's orbit stands over the poles beyond the Moon", async () => {
    const { ts, stateOf } = await over([-1176, 399, 301], "2023-03-01T00:00:00Z", "2023-04-30T00:00:00Z", 1800);
    const R = BODIES[301].radiusKm;
    let far = { d: 0, z: 0 };
    let near = { d: Infinity, z: 0 };
    let maxY = 0;
    let minX = Infinity;
    for (const t of ts) {
      const p = point(stateOf, -1176, t, { centre: 301, rotating: true });
      const d = Math.hypot(p[0]!, p[1]!, p[2]!);
      if (d > far.d) far = { d, z: p[2]! };
      if (d < near.d) near = { d, z: p[2]! };
      maxY = Math.max(maxY, Math.abs(p[1]!));
      minX = Math.min(minX, p[0]!);
    }
    // NASA: about 70,000 km over the south pole at its farthest, about 1,600 km over the north pole at its closest
    expect(Math.abs(far.d - R - 70_000)).toBeLessThan(3_000);
    expect(far.z).toBeLessThan(-0.95 * far.d);
    expect(Math.abs(near.d - R - 1_600)).toBeLessThan(500);
    expect(near.z).toBeGreaterThan(0);
    // VN-SCN-015: fixed to the Earth-Moon line: never on Earth's side of the Moon, never far to either side of it
    expect(minX).toBeGreaterThan(-1_000);
    expect(maxY).toBeLessThan(20_000);
  });
});
