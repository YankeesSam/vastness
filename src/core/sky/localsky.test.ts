import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../ephem/ephemeris";
import { eclipticFromEquatorial } from "../frames";
import { rotationAngles } from "../rotation";
import { parseUtc } from "../time/scales";
import { bodyAltAz, type StateFn } from "./ground";
import { angularRadiusDeg, bodyPlace, localFrame, starPlace } from "./localsky";
import { unitFromRaDec } from "./stars";

// T-249, T-250 (VN-SCN-016, VN-SCN-025): the sky from a place on a body. On Earth the frame must give ground.ts's
// altitudes (checked against NOAA and Meeus in ground.test.ts); elsewhere the reference values are the published
// ones the requirement names: Earth stays within about 10 deg of one place in the sky from Apollo 11's site (the
// Moon is locked to Earth; libration moves it by up to about 8 deg), and the Sun from Pluto is about 1 arcminute
// across. Apollo 11's site: 0.67408 N, 23.47297 E (LROC). Ephemeris: F3 (public/ephem).

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
const IDS = [399, 301, 499, 599, 999];
const state: StateFn = (id, t, out) => {
  if (id === 10) {
    out.fill(0, 0, 6);
    return true;
  }
  return eph.state(id, t, out) === "ok";
};
const DEG = Math.PI / 180;
const dAng = (a: number, b: number): number => ((((a - b) % 360) + 540) % 360) - 180;

describe("local sky", () => {
  it("VN-SCN-016: on Earth the Sun and Moon are where ground.ts puts them (New York, 2026-06-21 noon)", async () => {
    const t = parseUtc("2026-06-21T16:57:00Z");
    await eph.load(t, IDS);
    const place = { lat: 40.7128, lon: -74.006 };
    const f = localFrame({ body: 399, ...place }, t, state)!;
    for (const id of [10, 301, 499]) {
      const a = bodyPlace(f, state, id, t)!;
      const b = bodyAltAz(state, id, place, t)!;
      expect(Math.abs(a.alt - b.alt)).toBeLessThan(0.002);
      expect(Math.abs(dAng(a.az, b.az)) * Math.cos(b.alt * DEG)).toBeLessThan(0.002);
    }
    // near local apparent noon at the solstice: high in the south, 90 - 40.71 + 23.44 = 72.7 deg
    const sun = bodyPlace(f, state, 10, t)!;
    expect(sun.alt).toBeGreaterThan(72);
    expect(sun.alt).toBeLessThan(73.2);
    expect(Math.abs(dAng(sun.az, 180))).toBeLessThan(5);
    // refraction is added only when asked: about 0.3 arcmin at 72 deg
    expect(bodyPlace(f, state, 10, t, true)!.alt - sun.alt).toBeCloseTo(0.005, 2);
  });

  it("VN-SCN-016: Polaris stands at about the latitude", async () => {
    const t = parseUtc("2026-01-01T03:00:00Z");
    await eph.load(t, IDS);
    const f = localFrame({ body: 399, lat: 40.7128, lon: -74.006 }, t, state)!;
    const out = [0, 0];
    starPlace(f, eclipticFromEquatorial(unitFromRaDec(37.955, 89.264)), out);
    expect(Math.abs(out[0]! - 40.71)).toBeLessThan(1);
  });

  it("VN-SCN-025: from Apollo 11's site Earth stays within 10 deg of one place over a month", async () => {
    const t0 = parseUtc("2026-01-01T00:00:00Z");
    const dirs: number[][] = [];
    for (let k = 0; k <= 60; k++) {
      const t = t0 + k * 12 * 3600;
      await eph.load(t, IDS);
      const f = localFrame({ body: 301, lat: 0.67408, lon: 23.47297 }, t, state)!;
      const e = bodyPlace(f, state, 399, t)!;
      expect(e.alt).toBeGreaterThan(0); // always up
      dirs.push([
        Math.cos(e.alt * DEG) * Math.sin(e.az * DEG),
        Math.cos(e.alt * DEG) * Math.cos(e.az * DEG),
        Math.sin(e.alt * DEG),
      ]);
    }
    const m = [0, 1, 2].map((i) => dirs.reduce((s, d) => s + d[i]!, 0));
    const l = Math.hypot(m[0]!, m[1]!, m[2]!);
    const worst = Math.max(...dirs.map((d) => Math.acos((d[0]! * m[0]! + d[1]! * m[1]! + d[2]! * m[2]!) / l) / DEG));
    expect(worst).toBeLessThan(10);
    expect(worst).toBeGreaterThan(2); // libration does move it
  });

  it("VN-SCN-025: the Sun from Pluto is about 1 arcminute across", async () => {
    const t = parseUtc("2026-06-01T00:00:00Z");
    await eph.load(t, IDS);
    const f = localFrame({ body: 999, lat: 20, lon: 175 }, t, state)!;
    const sun = bodyPlace(f, state, 10, t)!;
    const across = 2 * angularRadiusDeg(695_700, sun.distance) * 60;
    expect(across).toBeGreaterThan(0.8);
    expect(across).toBeLessThan(1.2);
  });

  it("VN-SCN-025: at a body's north pole its north pole of rotation is overhead", async () => {
    const t = parseUtc("2026-06-01T00:00:00Z");
    await eph.load(t, IDS);
    const a = new Float64Array(3);
    rotationAngles(499, t, a);
    const f = localFrame({ body: 499, lat: 90, lon: 0 }, t, state)!;
    const out = [0, 0];
    starPlace(f, eclipticFromEquatorial(unitFromRaDec(a[0]!, a[1]!)), out);
    expect(out[0]).toBeGreaterThan(89.99);
  });
});
