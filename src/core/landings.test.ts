import { describe, expect, it } from "vitest";
import raw from "../../data/landings.json";
import catalog from "../../data/catalog.json";
import moonRef from "../../testdata/reference/301.json";
import type { Ephemeris } from "./ephem/ephemeris";
import { isSafeUrl } from "./catalog/schema";
import {
  facesCamera,
  LANDING_ID_MIN,
  LANDINGS,
  landingById,
  landingObjects,
  landingShown,
  latLonText,
  surfaceOffset,
  validateLandings,
  withLandings,
} from "./landings";
import { ROTATING_BODIES } from "./rotation";
import { parseUtc } from "./time/scales";

const DAY = 86400;

describe("landing sites (VN-EXT-029)", () => {
  it("VN-EXT-029: data/landings.json is valid: sources, dates, frames, statuses, bodies with a rotation model", () => {
    expect(() => validateLandings(raw)).not.toThrow();
    expect(LANDINGS.length).toBeGreaterThanOrEqual(40);
    for (const s of LANDINGS) {
      expect(isSafeUrl(s.source.url), s.name).toBe(true);
      expect(ROTATING_BODIES).toContain(s.body);
      expect(s.id).toBeGreaterThanOrEqual(LANDING_ID_MIN);
    }
    // the bodies the requirement names
    expect(new Set(LANDINGS.map((s) => s.body))).toEqual(new Set([301, 499, 299, 606]));
    // an operational one is marked as such
    expect(landingById(LANDINGS.find((s) => s.name === "Perseverance")!.id)!.status).toBe("operating");
  });

  it("VN-EXT-029: the checker reports bad entries together", () => {
    const bad = {
      sites: [
        { ...raw.sites[0], lat: 95, source: { title: "x", url: "http://x" } },
        { ...raw.sites[1], id: raw.sites[0]!.id, status: "lost", body: 12345 },
      ],
    };
    expect(() => validateLandings(bad)).toThrow(
      /lat.*\n.*source\.url.*\n.*duplicate id.*\n.*status.*\n.*rotation model/s,
    );
  });

  it("VN-EXT-029: generated catalog objects do not reuse a catalog name", () => {
    const names = new Set(catalog.objects.flatMap((o) => [o.name, ...o.aliases].map((n) => n.toLowerCase())));
    for (const o of landingObjects()) {
      expect(o.type).toBe("landing");
      for (const n of [o.name, ...o.aliases]) expect(names.has(n.toLowerCase()), n).toBe(false);
      expect(o.parent).toBe(landingById(o.id)!.body);
    }
  });

  it("VN-EXT-029, VN-SCN-009: a site sits on the surface and turns with the body", () => {
    const opp = LANDINGS.find((s) => s.name === "Opportunity")!;
    const t = parseUtc("2010-01-01T00:00:00");
    const a = new Float64Array(3);
    const b = new Float64Array(3);
    expect(surfaceOffset(opp, t, a)).toBe(true);
    expect(Math.hypot(a[0]!, a[1]!, a[2]!)).toBeCloseTo(3389.5, 0); // Mars mean radius (IAU 2015)
    // one sidereal day later (24.6229 h) it is back where it was; half a day later it is on the other side
    surfaceOffset(opp, t + 1.02595675 * DAY, b);
    expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)).toBeLessThan(1);
    surfaceOffset(opp, t + 0.513 * DAY, b);
    expect(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!)).toBeGreaterThan(6000);
  });

  it("VN-EXT-029: the near-side Apollo 11 site faces Earth (F2 Moon positions from Horizons)", () => {
    const a11 = LANDINGS.find((s) => s.name === "Apollo 11")!;
    const off = new Float64Array(3);
    for (const p of moonRef.samples) {
      surfaceOffset(a11, p.t, off);
      const r = Math.hypot(off[0]!, off[1]!, off[2]!);
      const d = Math.hypot(p.x, p.y, p.z);
      // angle between the site's direction from the Moon's centre and the direction to Earth
      const deg = (Math.acos(-(off[0]! * p.x + off[1]! * p.y + off[2]! * p.z) / (r * d)) * 180) / Math.PI;
      // 23.5 degrees from the mean sub-Earth point, plus up to about 10 degrees of libration
      expect(deg).toBeGreaterThan(13);
      expect(deg).toBeLessThan(34);
    }
  });

  it("VN-EXT-029: in the ephemeris a site is its body's state plus the surface offset, from the landing date", () => {
    const site = LANDINGS.find((s) => s.name === "Curiosity")!;
    const marsState = [1e8, 2e7, -3e6, 10, 20, -1];
    const mars = (_id: number, _t: number, out: Float64Array, o = 0) => {
      for (let k = 0; k < 6; k++) out[o + k] = marsState[k]!;
      return "ok" as const;
    };
    const base = {
      ids: [499],
      has: (id: number) => id === 499,
      name: () => "Mars",
      center: () => 10,
      coverage: () => ({ start: -1e10, end: 1e10 }),
      chunksAt: () => [],
      load: () => Promise.resolve(),
      relativeState: () => "outside" as const,
      state: mars,
      peek: mars,
      illustrativeEdge: () => undefined,
      illustrative: () => "outside" as const,
    } as unknown as Ephemeris;
    const eph = withLandings(base);
    expect(eph.has(site.id)).toBe(true);
    expect(eph.center(site.id)).toBe(499);
    const landed = parseUtc(`${site.date}T00:00:00`);
    expect(eph.coverage(site.id)!.start).toBe(landed);
    const out = new Float64Array(6);
    expect(eph.state(site.id, landed - DAY, out)).toBe("outside");
    const t = landed + 100 * DAY;
    expect(eph.state(site.id, t, out)).toBe("ok");
    const off = new Float64Array(3);
    surfaceOffset(site, t, off);
    for (let k = 0; k < 3; k++) expect(out[k]).toBeCloseTo(marsState[k]! + off[k]!, 6);
    // velocity: the body's plus the spin of the surface (Mars's equator turns at about 0.24 km/s)
    const spin = Math.hypot(out[3]! - 10, out[4]! - 20, out[5]! + 1);
    expect(spin).toBeGreaterThan(0.2);
    expect(spin).toBeLessThan(0.25);
    // a load for a site loads its body
    expect(eph.chunksAt(t, [site.id])).toEqual([]);
  });

  it("VN-EXT-029: a site on the far side of its body is hidden", () => {
    const site = Float64Array.of(0, 0, 3389.5);
    const centre = Float64Array.of(0, 0, 0);
    expect(facesCamera(site, 0, centre, 0, Float64Array.of(0, 0, 20000))).toBe(true);
    expect(facesCamera(site, 0, centre, 0, Float64Array.of(0, 0, -20000))).toBe(false);
    expect(facesCamera(site, 0, centre, 0, Float64Array.of(20000, 0, 0))).toBe(false); // below the horizon
  });

  it("VN-EXT-029: markers show near their body or when selected", () => {
    expect(landingShown(3389.5 * 10, 3389.5, false)).toBe(true);
    expect(landingShown(3389.5 * 100, 3389.5, false)).toBe(false);
    expect(landingShown(3389.5 * 100, 3389.5, true)).toBe(true);
  });

  it("VN-EXT-029: coordinates read as degrees north/south and east/west", () => {
    expect(latLonText(-4.5895, 137.4417)).toBe("4.5895° S, 137.4417° E");
    expect(latLonText(0.67416, -23.47314)).toBe("0.67416° N, 23.47314° W");
  });
});
