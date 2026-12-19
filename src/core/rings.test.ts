import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import {
  ADAMS_ARCS,
  adamsArcShift,
  FAINT_RINGS,
  faintAlpha,
  RINGS_INNER_KM,
  RINGS_OUTER_KM,
  ringAt,
  ringOpacity,
  ringPlane,
  saturnPole,
} from "./rings";
import { parseUtc } from "./time/scales";

const DEG = Math.PI / 180;

async function sunElevationAtSaturn(iso: string): Promise<number> {
  const dir = new URL("../../public/ephem/", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const t = parseUtc(iso);
  await eph.load(t, [10, 699]);
  const sun = new Float64Array(6);
  const sat = new Float64Array(6);
  expect(eph.state(10, t, sun)).toBe("ok");
  expect(eph.state(699, t, sat)).toBe("ok");
  const d = [sun[0]! - sat[0]!, sun[1]! - sat[1]!, sun[2]! - sat[2]!];
  const n = Math.hypot(d[0]!, d[1]!, d[2]!);
  const p = saturnPole(t);
  const e = Math.asin((d[0]! * p[0]! + d[1]! * p[1]! + d[2]! * p[2]!) / n) / DEG;
  return e;
}

describe("Saturn's rings (VN-SCN-006)", () => {
  it("VN-SCN-006: ring regions and gaps follow the NSSDCA fact sheet radii", () => {
    expect(RINGS_INNER_KM).toBe(74_658);
    expect(RINGS_OUTER_KM).toBe(136_780);
    expect(ringAt(80_000)!.name).toBe("C");
    expect(ringAt(100_000)!.name).toBe("B");
    expect(ringAt(120_000)!.name).toBe("Cassini division");
    expect(ringAt(130_000)!.name).toBe("A");
    expect(ringAt(70_000)).toBeNull();
    expect(ringAt(140_000)).toBeNull();
  });

  it("VN-SCN-006: opacity 1 - exp(-tau/mu): B densest, Cassini division nearly clear, thicker towards edge-on", () => {
    expect(ringOpacity(100_000)).toBeGreaterThan(0.7);
    expect(ringOpacity(120_000)).toBeLessThan(0.1);
    expect(ringOpacity(80_000, 0.2)).toBeGreaterThan(ringOpacity(80_000, 1));
    expect(ringOpacity(50_000)).toBe(0);
  });

  it("VN-SCN-006: the ring plane holds the Sun at Saturn's equinox, 2009-08-11 (NASA Cassini), within 0.05 degrees", async () => {
    expect(Math.abs(await sunElevationAtSaturn("2009-08-11T00:00:00Z"))).toBeLessThan(0.05);
  });

  it("VN-SCN-006: at the northern solstice, 2017-05-24 (NASA Cassini), the Sun is 26.7 degrees north of the rings (obliquity 26.73)", async () => {
    expect(Math.abs((await sunElevationAtSaturn("2017-05-24T00:00:00Z")) - 26.73)).toBeLessThan(0.1);
  });
});

async function sunElevationOver(id: number, iso: string): Promise<number> {
  const dir = new URL("../../public/ephem/", import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const t = parseUtc(iso);
  await eph.load(t, [10, id]);
  const sun = new Float64Array(6);
  const pl = new Float64Array(6);
  expect(eph.state(10, t, sun)).toBe("ok");
  expect(eph.state(id, t, pl)).toBe("ok");
  const d = [sun[0]! - pl[0]!, sun[1]! - pl[1]!, sun[2]! - pl[2]!];
  const pole = new Float64Array(3);
  expect(ringPlane(id, t, pole, new Float64Array(3))).toBe(true);
  return Math.asin((d[0]! * pole[0]! + d[1]! * pole[1]! + d[2]! * pole[2]!) / Math.hypot(d[0]!, d[1]!, d[2]!)) / DEG;
}

const system = (id: number) => FAINT_RINGS.find((s) => s.planet === id)!;
const ring = (id: number, name: string) => system(id).rings.find((r) => r.name === name)!;
const mid = (r: { innerKm: number; outerKm: number }) => (r.innerKm + r.outerKm) / 2;

describe("Faint rings of Jupiter, Uranus and Neptune (VN-SCN-019)", () => {
  it("VN-SCN-019: radii from the PDS Rings Node: Uranus epsilon 51,149 km, Neptune Adams 62,932 km, Jupiter main to 128,940 km", () => {
    expect(mid(ring(799, "Epsilon"))).toBe(51_149);
    expect(mid(ring(899, "Adams"))).toBe(62_932);
    expect(ring(899, "Adams").arcs).toBe(true);
    expect(ring(599, "Main").outerKm).toBe(128_940);
    expect(ring(599, "Halo").outerKm).toBe(ring(599, "Main").innerKm);
    expect(mid(ring(899, "Galle"))).toBe(41_900);
    expect(mid(ring(899, "Le Verrier"))).toBe(53_200);
  });

  it("VN-SCN-019: Jupiter main and halo, Uranus's nine classical rings, Neptune's four, inner to outer", () => {
    expect(system(599).rings.map((r) => r.name)).toEqual(["Halo", "Main"]);
    expect(system(799).rings.map((r) => r.name)).toEqual([
      "6",
      "5",
      "4",
      "Alpha",
      "Beta",
      "Eta",
      "Gamma",
      "Delta",
      "Epsilon",
    ]);
    expect(system(899).rings.map((r) => r.name)).toEqual(["Galle", "Le Verrier", "Lassell", "Adams"]);
    for (const s of FAINT_RINGS)
      for (let i = 0; i < s.rings.length; i++) {
        expect(s.rings[i]!.outerKm).toBeGreaterThan(s.rings[i]!.innerKm);
        if (i) expect(s.rings[i]!.innerKm).toBeGreaterThanOrEqual(s.rings[i - 1]!.outerKm);
      }
  });

  it("VN-SCN-019: faint by default: drawn opacity grows with optical depth and stays under 0.42", () => {
    expect(faintAlpha(1e-6)).toBeGreaterThan(0.015);
    expect(faintAlpha(1e-6)).toBeLessThan(0.05); // Jupiter's halo barely there
    expect(faintAlpha(1.5e-4)).toBeLessThan(faintAlpha(0.0045)); // Neptune's Lassell sheet under the Adams ring
    expect(faintAlpha(0.0045)).toBeLessThan(faintAlpha(1.4));
    expect(faintAlpha(1e-9)).toBeCloseTo(0.015, 6);
    expect(faintAlpha(1.4)).toBeCloseTo(0.415, 6);
  });

  it("VN-SCN-019: the Adams arcs move at 820.1194 deg/day from Voyager's epoch, 1989-08-18", () => {
    const t0 = parseUtc("1989-08-18T00:00:00Z");
    const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
    expect(off(adamsArcShift(t0), 0)).toBeLessThan(1e-4); // TDB - TT is under 2 ms
    expect(off(adamsArcShift(t0 + 86400), 820.1194 - 720)).toBeLessThan(1e-4);
    expect(ADAMS_ARCS.map((a) => a.name)).toEqual(["Fraternite", "Egalite 1", "Egalite 2", "Liberte", "Courage"]);
  });

  it("VN-SCN-019: the rings lie in Uranus's equator: the Sun crosses them at Uranus's equinox, 2007-12-07 (NASA), within 0.1 degrees", async () => {
    expect(Math.abs(await sunElevationOver(799, "2007-12-07T00:00:00Z"))).toBeLessThan(0.1);
  });

  it("VN-SCN-019: Jupiter's ring plane stays within 3.2 degrees of the Sun (obliquity 3.13)", async () => {
    for (const iso of ["2010-01-01T00:00:00Z", "2016-01-01T00:00:00Z", "2026-01-01T00:00:00Z"])
      expect(Math.abs(await sunElevationOver(599, iso))).toBeLessThan(3.2);
  });
});
