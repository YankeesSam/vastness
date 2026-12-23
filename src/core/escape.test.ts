import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import {
  asymptote,
  asymptotePosition,
  encounterLabel,
  encounterTdb,
  lineSteps,
  ESCAPE_SPAN_YEARS,
  ESCAPING_PROBES,
  probeAsymptote,
} from "./escape";
import { equatorialFromEcliptic } from "./frames";
import { JULIAN_YEAR_S } from "./lighttime";
import { SGL_AU, SGL_KM, sglArrival, yearOf } from "./sgl";
import { parseUtc } from "./time/scales";

// T-284 (VN-SCN-028) and T-291 (VN-SCL-009): the escaping probes' asymptotes and the solar gravitational lens.

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const ephemeris = () => createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));

const DEG = Math.PI / 180;

describe("escaping probes", () => {
  // Bailer-Jones and Farnocchia 2019, Table 1: barycentric ICRF direction (deg) and speed (km/s) of each asymptote
  it.each([
    [-31, 262.876, 12.3199, 16.6048],
    [-32, 316.2717, -67.5491, 14.855],
    [-23, 83.4169, 26.2171, 11.3149],
    [-24, 291.8277, -9.2212, 10.4439],
  ])("VN-SCN-028: %i leaves along the published asymptote", async (id, ra, dec, speed) => {
    const a = (await probeAsymptote(ephemeris(), id))!;
    const u = equatorialFromEcliptic(a.dir);
    const p = [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
    const off = Math.acos(Math.min(1, u[0]! * p[0]! + u[1]! * p[1]! + u[2]! * p[2]!)) / DEG;
    expect(off).toBeLessThan(0.05);
    expect(Math.abs(a.speed - speed)).toBeLessThan(0.01);
  });

  it("VN-SCN-028: New Horizons escapes too; the line runs straight at the asymptotic speed", async () => {
    const a = (await probeAsymptote(ephemeris(), -98))!;
    expect(a.speed).toBeGreaterThan(12);
    expect(a.speed).toBeLessThan(13);
    const end = asymptotePosition(a, a.t + ESCAPE_SPAN_YEARS * JULIAN_YEAR_S, new Float64Array(3));
    const km = Math.hypot(end[0]! - a.from[0]!, end[1]! - a.from[1]!, end[2]! - a.from[2]!);
    expect(km / (a.speed * ESCAPE_SPAN_YEARS * JULIAN_YEAR_S)).toBeCloseTo(1, 9);
  });

  it("VN-SCN-028: a hyperbola's asymptote from two points on it is the same; a bound orbit has none", () => {
    // periapsis at x = 1, mu = 1, v = 2: v_inf = sqrt(2), e = 3, true anomaly at infinity acos(-1/3)
    const a = asymptote(0, [1, 0, 0, 0, 2, 0], 1)!;
    expect(a.speed).toBeCloseTo(Math.SQRT2, 12);
    expect(a.dir[0]).toBeCloseTo(-1 / 3, 12);
    expect(a.dir[1]).toBeCloseTo(Math.sqrt(8) / 3, 12);
    expect(asymptote(0, [1, 0, 0, 0, 1.2, 0], 1)).toBeNull();
  });

  it("VN-SCN-028: a long line is cut into steps that at most double", () => {
    const s = lineSteps(1e10, 5e13);
    expect([s[0], s[1], s[s.length - 1]]).toEqual([0, 1e10, 5e13]);
    for (let i = 2; i < s.length; i++) expect(s[i]! / s[i - 1]!).toBeLessThanOrEqual(2);
  });

  it("VN-SCN-028: the encounter table is the paper's, in order of time, with distance and date in the label", () => {
    for (const p of ESCAPING_PROBES) {
      const t = p.encounters.map(encounterTdb);
      expect([...t].sort((x, y) => x - y)).toEqual(t);
    }
    const v1 = ESCAPING_PROBES.find((p) => p.id === -31)!;
    expect(encounterLabel(v1.encounters[1]!)).toBe("Gliese 445 · 1.9 ly away, about the year 46,000");
    expect(ESCAPING_PROBES.find((p) => p.id === -98)!.encounters).toEqual([]); // the paper leaves it out
  });
});

describe("solar gravitational lens", () => {
  it("VN-SCL-009: rays grazing the Sun meet 548 AU out", () => {
    expect(SGL_AU).toBeCloseTo(547.8, 0);
  });

  it("VN-SCL-009: Voyager 1, at 3.6 AU a year (JPL), arrives in the 2130s", async () => {
    const eph = ephemeris();
    const t = parseUtc("2026-01-01T00:00:00Z");
    await eph.load(t, [-31]);
    const s = new Float64Array(6);
    expect(eph.state(-31, t, s)).toBe("ok");
    const at = sglArrival(t, s)!;
    const r = Math.hypot(s[0]!, s[1]!, s[2]!) / AU_KM;
    expect(Math.abs(yearOf(at) - (2026 + (SGL_AU - r) / 3.57))).toBeLessThan(2);
    const p = [0, 1, 2].map((i) => s[i]! + s[i + 3]! * (at - t));
    expect(Math.hypot(p[0]!, p[1]!, p[2]!) / SGL_KM).toBeCloseTo(1, 9);
  });

  it("VN-SCL-009: no arrival for a probe still among the planets or falling inward", () => {
    expect(sglArrival(0, [5 * AU_KM, 0, 0, 20, 0, 0])).toBeNull();
    expect(sglArrival(0, [50 * AU_KM, 0, 0, -20, 0, 0])).toBeNull();
  });
});
