import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUtc } from "../time/scales";
import { STD_MAG, isSunlit, magnitude, nextPasses, sunDirection, type PassSatellite } from "./passes";
import { fromOmm, initialize, type Omm } from "./sgp4";

// T-252, VN-INF-022: the reference is an independent run on the same elements, never our own output:
// testdata/passes/reference.json from Skyfield 1.55 (python-sgp4 2.27, its own TEME to ITRS rotation, WGS84 observer,
// JPL DE421 for the Sun), made by testdata/passes/make_reference.py. The elements are a fixed copy
// (testdata/passes/elements.json), so refreshing data/satellites.json does not move the test.

const read = (f: string): string => readFileSync(new URL(`../../../testdata/passes/${f}`, import.meta.url), "utf8");

interface RefPoint {
  t: string;
  az: number;
  alt: number;
}
interface RefPass {
  norad: number;
  rise: RefPoint;
  max: RefPoint;
  set: RefPoint;
  sunlit: boolean;
  sunAlt: number;
  range: number;
}
interface RefPlace {
  name: string;
  lat: number;
  lon: number;
  height: number;
  passes: RefPass[];
}

const elements = JSON.parse(read("elements.json")) as {
  satellites: Array<{ norad: number; name: string; omm: Omm & { EPOCH: string } }>;
};
const ref = JSON.parse(read("reference.json")) as { start: string; days: number; places: RefPlace[] };

const sats: PassSatellite[] = elements.satellites.map((s) => ({
  norad: s.norad,
  name: s.name,
  epoch: parseUtc(s.omm.EPOCH),
  sat: initialize(fromOmm(s.omm)),
  stdMag: STD_MAG[s.norad] ?? null,
}));

const start = parseUtc(ref.start.replace(/Z$/, ""));
const end = start + ref.days * 86400;
const t = (iso: string): number => parseUtc(iso.replace(/Z$/, ""));
const dAz = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

describe("satellite passes (VN-INF-022)", () => {
  for (const place of ref.places) {
    it(`VN-INF-022: every pass over ${place.name} for three days agrees with Skyfield within a minute`, () => {
      const site = { lat: place.lat, lon: place.lon, height: place.height / 1000 };
      const got = nextPasses(sats, site, start, end);
      expect(got.length).toBe(place.passes.length);
      for (let i = 0; i < got.length; i++) {
        const g = got[i]!;
        const r = place.passes[i]!;
        expect(g.norad).toBe(r.norad);
        // VN-INF-022: times within a minute (they agree to seconds)
        expect(Math.abs(g.rise.t - t(r.rise.t))).toBeLessThan(60);
        expect(Math.abs(g.max.t - t(r.max.t))).toBeLessThan(60);
        expect(Math.abs(g.set.t - t(r.set.t))).toBeLessThan(60);
        // directions and the highest altitude
        expect(dAz(g.rise.az, r.rise.az)).toBeLessThan(0.5);
        expect(dAz(g.set.az, r.set.az)).toBeLessThan(0.5);
        expect(Math.abs(g.max.alt - r.max.alt)).toBeLessThan(0.2);
        // the Sun: the almanac formula against DE421
        expect(Math.abs(g.sunAlt - r.sunAlt)).toBeLessThan(0.1);
        // sunlit at the highest point (Skyfield: the line to DE421's Sun against a sphere)
        expect(g.sunlit, `${r.norad} at ${r.max.t}`).toBe(r.sunlit);
      }
    });
  }

  it("VN-INF-022: a pass is visible only while the satellite is sunlit and the sky dark, with a magnitude", () => {
    const site = { lat: 40.7128, lon: -74.006, height: 0.01 };
    const got = nextPasses(sats, site, start, end);
    for (const p of got) {
      if (p.visible) {
        expect(p.mag).not.toBeNull();
        expect(p.visible.from.t).toBeGreaterThanOrEqual(p.rise.t);
        expect(p.visible.to.t).toBeLessThanOrEqual(p.set.t);
      } else expect(p.mag).toBeNull();
      // a sunlit highest point under a dark sky is a visible pass
      if (p.sunlit && p.sunAlt < -6) expect(p.visible).not.toBeNull();
      // daylight passes are never visible
      if (p.sunAlt > 0 && p.visible) expect(p.visible.from.t).not.toBe(p.max.t);
    }
    // the Tiangong pass at 22:30 UTC on 15 December rises at dusk (Sun -12 deg) sunlit: visible, brighter than 1
    const css = got.find((p) => p.norad === 48274 && Math.abs(p.max.t - t("2026-12-15T22:35:16Z")) < 60)!;
    expect(css.visible).not.toBeNull();
    expect(css.mag!).toBeLessThan(1);
    expect(css.mag!).toBeGreaterThan(-3);
    // the ISS at 09:28 UTC on 15 December (before dawn, Sun -30 deg): in Earth's shadow at its highest (Skyfield
    // agrees), it leaves the shadow on the way down: visible only after the highest point
    const iss = got.find((p) => p.norad === 25544 && Math.abs(p.max.t - t("2026-12-15T09:28:52Z")) < 60)!;
    expect(iss.sunlit).toBe(false);
    expect(iss.visible!.from.t).toBeGreaterThan(iss.max.t);
  });

  it("VN-INF-022: the magnitude convention: the standard magnitude at 1000 km half lit, 5 log r and a Lambert phase", () => {
    expect(magnitude(-1.8, 1000, 90)).toBeCloseTo(-1.8, 10);
    expect(magnitude(-1.8, 2000, 90)).toBeCloseTo(-1.8 + 5 * Math.log10(2), 10);
    // full phase is pi times brighter than half: 1.24 magnitudes
    expect(magnitude(0, 1000, 0)).toBeCloseTo(-2.5 * Math.log10(Math.PI), 10);
    // an overhead ISS at 420 km, Sun behind the observer: bright, short of its observed best of about -5.9
    expect(magnitude(STD_MAG[25544]!, 420, 30)).toBeGreaterThan(-5.9);
    expect(magnitude(STD_MAG[25544]!, 420, 30)).toBeLessThan(-3.5);
  });

  it("VN-INF-022: the shadow: behind the Earth from the Sun is dark, beside it lit", () => {
    const s = [1, 0, 0];
    expect(isSunlit([-6800, 0, 0], s)).toBe(false);
    expect(isSunlit([-6800, 6500, 0], s)).toBe(true);
    expect(isSunlit([6800, 0, 0], s)).toBe(true);
    // the Sun at the June solstice: declination +23.44 deg
    const { u } = sunDirection(2461213.0); // 2026-06-21 12:00 UT
    expect(Math.asin(u[2]) * (180 / Math.PI)).toBeCloseTo(23.44, 1);
  });
});
