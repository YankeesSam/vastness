import { describe, expect, it } from "vitest";
import { equatorialFromEcliptic } from "../frames";
import { parseUtc } from "../time/scales";
import { linksAt, SNAPSHOT_WINDOW_S, stationOffset, WGS84_A_KM } from "./dsn";
import type { DsnFile } from "./types";

// T-110 (VN-EXT-012): where the DSN complexes are at a time, and when the snapshot's links are shown.

const DEG = Math.PI / 180;

/** GMST in degrees (IAU 1982, Astronomical Almanac B6; UT1 taken as UTC, under a second apart). */
function gmstDeg(jdUt: number): number {
  return (((280.46061837 + 360.98564736629 * (jdUt - 2451545.0)) % 360) + 360) % 360;
}

describe("DSN complexes on the turning Earth", () => {
  it("VN-EXT-012: a complex sits on the surface at its latitude, at right ascension GMST + longitude", () => {
    const out = new Float64Array(3);
    const madrid = { lat: 40.2413554, lon: -4.2480085 };
    // GMST and the latitude are of date; the result is in J2000 axes. At J2000 they agree closely; by 2026 precession
    // has moved the equator by up to 0.36 deg (50.3"/yr in RA). The IAU model's W for Earth is itself a rough fit (about
    // 0.05 deg from GMST at J2000, TDB days against UT1). 0.5 deg is 55 km on the ground, far below a pixel at any view
    // where a link to a spacecraft is seen.
    for (const [iso, tol] of [
      ["2000-01-01T12:00:00", 0.1],
      ["2000-01-02T03:00:00", 0.1],
      ["2026-12-02T16:21:51", 0.5],
      ["2026-06-21T03:00:00", 0.5],
    ] as const) {
      const t = parseUtc(iso);
      expect(stationOffset(madrid, t, out)).toBe(true);
      const r = Math.hypot(out[0]!, out[1]!, out[2]!);
      expect(r).toBeGreaterThan(6356);
      expect(r).toBeLessThan(WGS84_A_KM);
      const eq = equatorialFromEcliptic(out);
      // geocentric latitude of geodetic 40.2414 deg on WGS84: atan((1 - e^2) tan(lat)) = 40.0507 deg
      expect(Math.abs(Math.asin(eq[2]! / r) / DEG - 40.0507)).toBeLessThan(tol);
      const ra = (((Math.atan2(eq[1]!, eq[0]!) / DEG) % 360) + 360) % 360;
      const [d, s] = iso.split("T");
      const [y, m, dd] = d!.split("-").map(Number);
      const [hh, mi, ss] = s!.split(":").map(Number);
      const jd = Date.UTC(y!, m! - 1, dd!, hh!, mi!, ss!) / 86_400_000 + 2440587.5;
      const want = (gmstDeg(jd) + madrid.lon + 360) % 360;
      const diff = Math.abs(((ra - want + 540) % 360) - 180);
      expect(diff).toBeLessThan(tol);
    }
  });

  it("VN-EXT-012: the snapshot's links are shown only within the window around its instant", () => {
    const file = { time: "2026-12-02T16:21:51Z", dishes: [{ links: [{ craft: -31 }] }] } as unknown as DsnFile;
    const t0 = parseUtc("2026-12-02T16:21:51");
    expect(linksAt(file, t0)).toBe(true);
    expect(linksAt(file, t0 + SNAPSHOT_WINDOW_S - 1)).toBe(true);
    expect(linksAt(file, t0 - SNAPSHOT_WINDOW_S + 1)).toBe(true);
    expect(linksAt(file, t0 + SNAPSHOT_WINDOW_S + 1)).toBe(false);
  });
});
