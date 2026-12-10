import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { extremes, PROFILE_SAMPLES, profileTimes, sampleProfile, windowSpan } from "./profile";
import { parseUtc } from "./time/scales";

// T-228 (VN-INF-018): speed and distance profiles on the shipped ephemeris (F3), checked against the held-out Horizons
// samples (F2) and Voyager 2's Jupiter gravity assist of 1979-07-09 (NASA JPL: closest approach 1979-07-09; the
// heliocentric speed roughly doubled, from about 10 to about 20 km/s, in JPL's Voyager 2 velocity-vs-distance plot).

const root = new URL("../../", import.meta.url);
const dir = new URL("public/ephem/", root);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const eph = () => createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
const YEAR = 365.25 * 86_400;
const VOYAGER_2 = -32;

describe("profile windows", () => {
  const cov = { start: 0, end: 100 * YEAR };
  it("VN-INF-018: the whole span is the coverage; 10 years and a year are centred on the time shown", () => {
    expect(windowSpan(cov, 50 * YEAR, "whole")).toEqual(cov);
    const ten = windowSpan(cov, 50 * YEAR, "10y")!;
    expect(ten.start).toBeCloseTo(45 * YEAR, 0);
    expect(ten.end).toBeCloseTo(55 * YEAR, 0);
    const one = windowSpan(cov, 50 * YEAR, "1y")!;
    expect(one.end - one.start).toBeCloseTo(YEAR, 0);
  });

  it("VN-INF-018: a window near an edge slides inside the coverage, and is cut only by a shorter coverage", () => {
    const early = windowSpan(cov, YEAR, "10y")!;
    expect(early.start).toBe(0);
    expect(early.end).toBeCloseTo(10 * YEAR, 0);
    const late = windowSpan(cov, 99.9 * YEAR, "10y")!;
    expect(late.end).toBe(cov.end);
    expect(late.start).toBeCloseTo(90 * YEAR, 0);
    expect(windowSpan({ start: 0, end: 3 * YEAR }, YEAR, "10y")).toEqual({ start: 0, end: 3 * YEAR });
  });

  it("VN-INF-018: at least 500 evenly spaced samples from start to end", () => {
    expect(PROFILE_SAMPLES).toBeGreaterThanOrEqual(500);
    const t = profileTimes({ start: 10, end: 20 }, 11);
    expect(Array.from(t)).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  });
});

describe("profile on F3", () => {
  it("VN-INF-018: Voyager 2's distances from the Sun agree with the held-out Horizons samples", async () => {
    const e = eph();
    const ref = JSON.parse(readFileSync(new URL(`testdata/reference/${VOYAGER_2}.json`, root), "utf8")) as {
      center: number;
      samples: Array<{ t: number; x: number; y: number; z: number }>;
    };
    expect(ref.center).toBe(10);
    const tol = (manifest.objects.find((o) => o.id === VOYAGER_2) as unknown as { tolerance_km: number }).tolerance_km;
    const s = ref.samples.filter((_, k) => k % 6 === 0);
    for (let k = 0; k + 1 < s.length; k++) {
      const p = await sampleProfile(e, VOYAGER_2, { start: s[k]!.t, end: s[k + 1]!.t }, 2);
      for (const [j, r] of [s[k]!, s[k + 1]!].entries())
        expect(Math.abs(p.sun[j]! - Math.hypot(r.x, r.y, r.z))).toBeLessThan(tol); // VN-EPH-003
    }
  });

  it("VN-INF-018: Voyager 2's heliocentric speed steps up by more than 5 km/s across the Jupiter flyby", async () => {
    const e = eph();
    const flyby = parseUtc("1979-07-09T22:29:00Z");
    const p = await sampleProfile(e, VOYAGER_2, { start: flyby - 0.25 * YEAR, end: flyby + 0.25 * YEAR }, 61);
    const before = p.speed[0]!;
    const after = p.speed[60]!;
    expect(after - before).toBeGreaterThan(5);
    // the step happens at the flyby, not spread over the months either side
    const k = p.speed.findIndex((v, j) => j > 0 && v - p.speed[j - 1]! > 1);
    expect(Math.abs(p.t[k]! - flyby)).toBeLessThan(10 * 86_400);
  });

  it("VN-INF-018: the whole-span profile has every sample, Earth distances, and extremes with their dates", async () => {
    const e = eph();
    const p = await sampleProfile(e, VOYAGER_2, windowSpan(e.coverage(VOYAGER_2)!, 0, "whole")!);
    expect(p.t.length).toBe(PROFILE_SAMPLES);
    expect(p.speed.every(Number.isFinite)).toBe(true);
    expect(p.earth!.every(Number.isFinite)).toBe(true);
    const sun = extremes(p.t, p.sun)!;
    expect(sun.min.value / AU_KM).toBeLessThan(1.1); // launched from Earth
    expect(sun.max.t).toBe(p.t[PROFILE_SAMPLES - 1]); // still going out
  });

  it("VN-INF-018: Earth's profile has no Earth distance; its distance from the Sun stays within 0.983..1.017 AU", async () => {
    const e = eph();
    const t = parseUtc("2026-01-01T00:00:00Z");
    const p = await sampleProfile(e, 399, windowSpan(e.coverage(399)!, t, "1y")!);
    expect(p.earth).toBeNull();
    const sun = extremes(p.t, p.sun)!;
    expect(sun.min.value / AU_KM).toBeGreaterThan(0.983);
    expect(sun.max.value / AU_KM).toBeLessThan(1.017);
    expect(extremes(p.t, p.speed)!.max.value).toBeCloseTo(30.3, 0); // at perihelion in early January
  });

  it("extremes skip missing samples and answer null for none", () => {
    const t = new Float64Array([1, 2, 3]);
    expect(extremes(t, new Float64Array([NaN, NaN, NaN]))).toBeNull();
    expect(extremes(t, new Float64Array([NaN, 5, 4]))).toEqual({ min: { value: 4, t: 3 }, max: { value: 5, t: 2 } });
  });
});
