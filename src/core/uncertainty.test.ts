import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { AU_KM, BODIES } from "./constants";
import { elementsToState } from "./ephem/elements";
import { createEphemeris, type Ephemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { parseUtc, tdbFromJd } from "./time/scales";
import { cloudOffsets, covarianceFactor, sampleOrbits, STRIDE, type UncertaintyFile } from "./uncertainty";

// T-278 (VN-SCN-026): orbit uncertainty clouds from the shipped SBDB covariances (public/neo/uncertainty.json) on the
// shipped ephemerides (F3).

const read = (p: string) => readFileSync(new URL(`../../public/${p}`, import.meta.url));
const file = JSON.parse(read("neo/uncertainty.json").toString()) as UncertaintyFile;
const byName = (n: string) => file.objects.find((o) => o.name === n)!;
const at = (day: string) => parseUtc(`${day}T00:00:00Z`);
const DEG = Math.PI / 180;
const MU = BODIES[10].gmKm3S2;

/** `a` with element i replaced. */
const swap = (a: readonly number[], i: number, v: number): number[] => a.map((x, k) => (k === i ? v : x));

let eph: Ephemeris;
beforeAll(() => {
  const manifest = JSON.parse(read("ephem/manifest.json").toString()) as EphemerisManifest;
  eph = createEphemeris(manifest, async (f) => read(`ephem/${f}`));
});

async function stateOf(id: number, t: number): Promise<Float64Array> {
  const s = new Float64Array(6);
  await eph.load(t, [id]);
  expect(eph.state(id, t, s)).toBe("ok");
  return s;
}

/** Root-mean-square offset of the cloud, km. */
async function spread(name: string, day: string, n = 400): Promise<number> {
  const o = byName(name);
  return cloudOffsets(sampleOrbits(o, n), at(day), await stateOf(o.id, at(day)), new Float64Array(3 * n));
}

describe("orbit uncertainty clouds (T-278)", () => {
  it("VN-SCN-026: covers every catalog comet, Apophis and the interstellar objects", () => {
    const catalog = JSON.parse(readFileSync(new URL("../../data/catalog.json", import.meta.url), "utf8")) as {
      objects: { id: number; type: string }[];
    };
    const want = catalog.objects.filter((o) => o.type === "comet").map((o) => o.id);
    expect(file.objects.map((o) => o.id)).toEqual([...want, 20099942, 50788063].sort((a, b) => a - b));
  });

  it("VN-SCN-026: the sampling is seeded, and its spread and correlations are the covariance's", () => {
    const o = byName("'Oumuamua");
    const a = sampleOrbits(o, 20_000);
    expect(sampleOrbits(o, 20_000).delta).toEqual(a.delta);
    expect(sampleOrbits(o, 100, 7).delta).not.toEqual(sampleOrbits(o, 100, 8).delta);
    const unit = [1, AU_KM, 86400, DEG, DEG, DEG];
    let k = 0;
    const sigma: number[] = [];
    for (let i = 0; i < 6; i++) sigma.push(Math.sqrt(o.cov[(i * (13 - i)) / 2]!));
    for (let i = 0; i < 6; i++) {
      for (let j = i; j < 6; j++) {
        let sum = 0;
        for (let s = 0; s < a.n; s++)
          sum += (a.delta[STRIDE * s + i]! / unit[i]!) * (a.delta[STRIDE * s + j]! / unit[j]!);
        const got = sum / a.n / (sigma[i]! * sigma[j]!);
        expect(Math.abs(got - o.cov[k++]! / (sigma[i]! * sigma[j]!))).toBeLessThan(0.04);
      }
    }
  });

  it("VN-SCN-026: refuses what is not a covariance", () => {
    expect(() => covarianceFactor([1, 2, 3])).toThrow(/21/);
    const identity = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1];
    expect(covarianceFactor(identity)[35]).toBe(1);
    expect(() => covarianceFactor(swap(identity, 1, 2))).toThrow(/semidefinite/);
    expect(() => covarianceFactor(swap(identity, 0, 0))).toThrow(/variance/);
  });

  it("VN-SCN-026: each sample is the two-body orbit of its own elements, turns later too", () => {
    // Encke's elements with the covariance made 1e4 times wider, against elementsToState as the reference
    const o = { ...byName("Encke") };
    o.cov = o.cov.map((x) => x * 1e4);
    const rad = [160 * DEG, 100 * DEG, 11 * DEG]; // node, peri, i: any orientation
    const c = sampleOrbits(o, 50);
    const conic = (d: ArrayLike<number>, t: number): Float64Array => {
      const e = o.e + d[0]!;
      const a = (o.q_au * AU_KM + d[1]!) / (1 - e);
      const M = Math.sqrt(MU / a ** 3) * (t - c.tp - d[2]!);
      const s = new Float64Array(6);
      elementsToState(a, e, rad[2]! + d[5]!, rad[0]! + d[3]!, rad[1]! + d[4]!, M, MU, s, 0);
      return s;
    };
    const out = new Float64Array(150);
    const outV = new Float64Array(150);
    for (const turns of [-3.3, 0.1, 0.5, 7.9]) {
      const t = c.tp + turns * c.period;
      const zero = conic(new Float64Array(7), t);
      const rms = cloudOffsets(c, t, zero, out, outV);
      for (let k = 0; k < c.n; k++) {
        const want = conic(c.delta.subarray(STRIDE * k, STRIDE * k + 7), t);
        for (let m = 0; m < 3; m++) {
          expect(Math.abs(out[3 * k + m]! - (want[m]! - zero[m]!))).toBeLessThan(2e-3 * rms);
          expect(Math.abs(outV[3 * k + m]! - (want[m + 3]! - zero[m + 3]!))).toBeLessThan(1e-3);
        }
      }
    }
  });

  it("VN-SCN-026: the cloud grows away from the observed arc", async () => {
    // 'Oumuamua was seen from October 2017 to January 2018, Apophis from 2004 to 2022
    const o = [];
    for (const d of ["2017-11-20", "2019-01-01", "2026-12-22", "2050-01-01", "2099-01-01"])
      o.push(await spread("'Oumuamua", d));
    for (let k = 1; k < o.length; k++) expect(o[k]!).toBeGreaterThan(1.5 * o[k - 1]!);
    expect(await spread("'Oumuamua", "1950-01-01")).toBeGreaterThan(20 * o[0]!);
    for (const x of file.objects) {
      const mid = new Date((Date.parse(x.first_obs) + Date.parse(x.last_obs)) / 2).toISOString().slice(0, 10);
      const inside = await spread(x.name, mid > "1900-01-02" ? mid : "1914-01-01");
      // the same place on the orbit where it comes back, else the end of the span
      const c = sampleOrbits(x, 1);
      let t = parseUtc(`${mid > "1900-01-02" ? mid : "1914-01-01"}T00:00:00Z`);
      const end = at(x.until ?? "2099-06-01");
      if (Number.isFinite(c.period) && t + c.period < end) t += Math.floor((end - t) / c.period) * c.period;
      else t = end - 86400 * 30;
      const n = 400;
      const late = cloudOffsets(sampleOrbits(x, n), t, await stateOf(x.id, t), new Float64Array(3 * n));
      expect(late, x.name).toBeGreaterThan(inside);
    }
  });

  it("VN-SCN-026: a cloud ends at every pass within half a Hill radius of Earth or Jupiter", async () => {
    const hill = { 399: 1.5e6, 599: 5.3e7 };
    const [a, b] = [new Float64Array(6), new Float64Array(6)];
    const [start, end] = [at("1900-02-01"), at("2099-12-01")];
    const ids = [...file.objects.map((o) => o.id), 399, 599];
    for (let t = start; t < end; t += 86400 * 1000) await eph.load(t, ids);
    await eph.load(end, ids);
    for (const o of file.objects) {
      const passes: number[] = [];
      for (const [planet, r] of Object.entries(hill)) {
        for (let t = start; t < end; t += 86400) {
          expect(eph.state(o.id, t, a)).toBe("ok");
          eph.state(Number(planet), t, b);
          if (Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) < r / 2) passes.push(t);
        }
      }
      const epoch = tdbFromJd(o.epoch_jd_tdb);
      const before = passes.filter((t) => t < epoch);
      const after = passes.filter((t) => t > epoch);
      expect(o.from !== undefined, `${o.name} from`).toBe(before.length > 0);
      expect(o.until !== undefined, `${o.name} until`).toBe(after.length > 0);
      if (o.from) expect(Math.abs(at(o.from) - before.at(-1)!)).toBeLessThan(120 * 86400);
      if (o.until) expect(Math.abs(at(o.until) - after[0]!)).toBeLessThan(120 * 86400);
    }
  });

  it("VN-SCN-026: Apophis' cloud before the 2029 pass agrees with CNEOS' published miss-distance range within 10% (D-053)", async () => {
    // CNEOS close-approach data API, orbit 220, retrieved 2026-12-22: 2029-Apr-13 21:46 TDB, distance
    // 0.000254090910 au, 3-sigma range 0.000254068999976 to 0.000254112821018 au.
    const nominalKm = 0.000254090910419299 * AU_KM;
    const sigma3 = ((0.000254112821017663 - 0.000254068999976389) / 2) * AU_KM;
    const id = 20099942;
    const n = 4000;
    const pass = tdbFromJd(2462240.407091969);
    const days = 5;
    const t0 = pass - days * 86400;
    const s = await stateOf(id, t0);
    const earth = await stateOf(399, t0);
    await eph.load(t0, [301]);
    await eph.load(pass, [399, 301]);
    const out = new Float64Array(3 * n);
    const outV = new Float64Array(3 * n);
    cloudOffsets(sampleOrbits(byName("Apophis"), n), t0, s, out, outV);

    // The miss distance of a geocentric state at t0: carried to six hours before the pass under Earth, the Sun and the
    // Moon (RK4, 10 minutes), then the perigee of its hyperbola.
    const muE = BODIES[399].gmKm3S2;
    const e6 = new Float64Array(6);
    const m6 = new Float64Array(6);
    const accel = (t: number, y: number[]): number[] => {
      eph.state(399, t, e6);
      eph.state(301, t, m6);
      const f = [y[3]!, y[4]!, y[5]!, 0, 0, 0];
      const r3 = Math.hypot(y[0]!, y[1]!, y[2]!) ** 3;
      for (const [mu, third] of [
        [MU, [-e6[0]!, -e6[1]!, -e6[2]!]],
        [BODIES[301].gmKm3S2, [m6[0]! - e6[0]!, m6[1]! - e6[1]!, m6[2]! - e6[2]!]],
      ] as const) {
        const d3 = Math.hypot(third[0]! - y[0]!, third[1]! - y[1]!, third[2]! - y[2]!) ** 3;
        const b3 = Math.hypot(third[0]!, third[1]!, third[2]!) ** 3;
        for (let m = 0; m < 3; m++) f[m + 3]! += mu * ((third[m]! - y[m]!) / d3 - third[m]! / b3);
      }
      for (let m = 0; m < 3; m++) f[m + 3]! -= (muE * y[m]!) / r3;
      return f;
    };
    const miss = (start: number[]): number => {
      let y = start;
      const steps = (days * 24 - 6) * 6;
      const dt = 600;
      const add = (a: number[], b: number[], k: number) => a.map((v, i) => v + k * b[i]!);
      for (let i = 0; i < steps; i++) {
        const t = t0 + i * dt;
        const k1 = accel(t, y);
        const k2 = accel(t + dt / 2, add(y, k1, dt / 2));
        const k3 = accel(t + dt / 2, add(y, k2, dt / 2));
        const k4 = accel(t + dt, add(y, k3, dt));
        y = y.map((v, j) => v + (dt / 6) * (k1[j]! + 2 * k2[j]! + 2 * k3[j]! + k4[j]!));
      }
      const [r, u] = [y.slice(0, 3), y.slice(3)];
      const h = Math.hypot(r[1]! * u[2]! - r[2]! * u[1]!, r[2]! * u[0]! - r[0]! * u[2]!, r[0]! * u[1]! - r[1]! * u[0]!);
      const energy = Math.hypot(...u) ** 2 / 2 - muE / Math.hypot(...r);
      return (h * h) / muE / (1 + Math.sqrt(1 + (2 * energy * h * h) / (muE * muE)));
    };
    const start = Array.from(s, (v, i) => v - earth[i]!);
    const nominal = miss(start);
    // offsets of a few km are linear in the miss distance: its gradient by central differences
    const gradient = start.map((_, i) => {
      const step = i < 3 ? 10 : 1e-5;
      return (miss(swap(start, i, start[i]! + step)) - miss(swap(start, i, start[i]! - step))) / (2 * step);
    });
    let sum = 0;
    for (let k = 0; k < n; k++) {
      let d = 0;
      for (let m = 0; m < 3; m++) d += gradient[m]! * out[3 * k + m]! + gradient[m + 3]! * outV[3 * k + m]!;
      sum += d * d;
    }
    const got = 3 * Math.sqrt(sum / n);
    expect(Math.abs(nominal - nominalKm)).toBeLessThan(100);
    // D-053: 5% over the published 3 sigma, all of it from two-body motion, which misses Earth's pull at the 0.11 au pass
    // of March 2021: the same covariance integrated with the planets gives 3.2777 km (session 107).
    const orbit = byName("Apophis").orbit_id;
    expect(got).toBeLessThan(1.1 * sigma3);
    if (orbit === "220") expect(got).toBeGreaterThan(0.9 * sigma3);
  });
});
