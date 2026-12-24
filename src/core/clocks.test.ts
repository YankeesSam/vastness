import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { clockRate, createClockRate, integrateClock, L_G, properSlowing, type StateOf } from "./clocks";
import { AU_KM, BODIES, C_KM_S } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { parseUtc } from "./time/scales";

const DAY = 86_400;
const YEAR = 365.25 * DAY;
const MU = BODIES[10].gmKm3S2;
const C2 = C_KM_S * C_KM_S;
const CRAFT = -999;

/** The Sun alone, Earth and a craft on circular orbits of these radii (km); nothing else is placed. */
const circles =
  (rEarth: number, rCraft: number): StateOf =>
  (id, t, out, o) => {
    if (id === 10) {
      out.fill(0, o, o + 6);
      return true;
    }
    if (id !== 399 && id !== CRAFT) return false;
    const r = id === 399 ? rEarth : rCraft;
    const w = Math.sqrt(MU / r ** 3);
    const a = w * t + (id === 399 ? 0 : 2); // well apart, so Earth's own gravity at the craft is next to nothing
    out.set([r * Math.cos(a), r * Math.sin(a), 0, -r * w * Math.sin(a), r * w * Math.cos(a), 0], o);
    return true;
  };

describe("clocks", () => {
  it("VN-INF-024: on a circular orbit the integration matches 1.5 GM / (r c^2) within 1 percent", async () => {
    for (const au of [0.3, 1.524, 5.2]) {
      const state = circles(AU_KM, au * AU_KM);
      const run = await integrateClock((t, out) => clockRate(state, CRAFT, t, out), 0, YEAR);
      // slowing of a circular orbit: U = GM/r and v^2/2 = GM/2r; Earth's clocks also sit in Earth's own gravity (L_G)
      const slow = (r: number) => (1.5 * MU) / (r * C2);
      const analytic = (slow(AU_KM) + L_G - slow(au * AU_KM)) * YEAR;
      expect(Math.abs(run! / analytic - 1)).toBeLessThan(0.01);
    }
  });

  it("VN-INF-024: Earth's own clock gains nothing on TT; one on Earth's orbit but away from Earth gains only L_G", () => {
    const r = createClockRate();
    expect(clockRate(circles(AU_KM, AU_KM), 399, 0, r)).toBe(true);
    expect(r.rate).toBe(0);
    expect(clockRate(circles(AU_KM, AU_KM), CRAFT, 0, r)).toBe(true);
    // Earth's pull at the craft, 1.7 AU off: 2e-14
    expect(Math.abs(r.rate - L_G)).toBeLessThan(1e-13);
  });

  it("VN-INF-024: no rate where the craft, the Sun or Earth has no position", () => {
    const r = createClockRate();
    expect(clockRate((id, t, o, k) => id !== CRAFT && circles(1e8, 1e8)(id, t, o, k), CRAFT, 0, r)).toBe(false);
    expect(clockRate((id, t, o, k) => id !== 10 && circles(1e8, 1e8)(id, t, o, k), CRAFT, 0, r)).toBe(false);
  });

  it("asks for what is missing once, and gives null when it still is not there", async () => {
    let loads = 0;
    const load = async () => void loads++;
    expect(await integrateClock(() => false, 0, DAY, { load })).toBeNull();
    expect(loads).toBe(1);
  });
});

describe("clocks on the shipped ephemeris (F3)", () => {
  const dir = new URL("../../public/ephem/", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const NATURAL = [10, 199, 299, 399, 301, 499, 599, 699, 799, 899];
  const state: StateOf = (id, t, out, o) => eph.state(id, t, out, o) === "ok";
  const gained = (id: number, from: number, to: number) =>
    integrateClock((t, out) => clockRate(state, id, t, out), from, to, { load: (t) => eph.load(t, [id, ...NATURAL]) });

  it("VN-INF-024: Earth's clocks run slow by the IAU's L_B, 1.550519768e-8 (IAU 2006 Resolution B3), on average", async () => {
    const from = parseUtc("1990-01-01T00:00:00Z");
    let sum = 0;
    const n = 24 * 366;
    for (let i = 0; i < n; i++) {
      const t = from + (i + 0.5) * ((24 * YEAR) / n);
      let s = properSlowing(state, 399, t);
      if (Number.isNaN(s)) {
        await eph.load(t, NATURAL);
        s = properSlowing(state, 399, t);
      }
      sum += s;
    }
    expect(Math.abs(sum / n - 1.550519768e-8)).toBeLessThan(2e-12);
  });

  it("VN-INF-024: Voyager 1's clock has gained about 21 s on Earth's since 1977", async () => {
    const cov = eph.coverage(-31)!;
    const s = await gained(-31, cov.start, parseUtc("2026-01-01T00:00:00Z"));
    // the most it could have: Earth's whole L_B less the slowing of its present 17 km/s, over 48.3 years: 21.2 s.
    // Its slower, deeper early years take a little off
    expect(s).toBeGreaterThan(19.5);
    expect(s).toBeLessThan(21.2);
  });

  it("VN-INF-024: Parker Solar Probe's loses about 35 ms a day at its closest perihelion", async () => {
    const t = parseUtc("2024-12-24T11:53:00Z");
    await eph.load(t, [-96, ...NATURAL]);
    const r = createClockRate();
    expect(clockRate(state, -96, t, r)).toBe(true);
    // vis-viva at 9.86 solar radii on an 88-day orbit, against L_B
    const q = 9.86 * 695_700;
    const a = (MU * (88 * DAY) ** 2) / (4 * Math.PI ** 2);
    const analytic = 1.550519768e-8 - (MU / q + MU * (1 / q - 1 / (2 * Math.cbrt(a)))) / C2;
    expect(Math.abs(r.rate / analytic - 1)).toBeLessThan(0.02);
    expect(r.rate * DAY * 1000).toBeCloseTo(-35, -1);
  });
});
