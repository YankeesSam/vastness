import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BODIES } from "../../core/constants";
import { createEphemeris, type Ephemeris, type EphemerisManifest } from "../../core/ephem/ephemeris";
import { parseUtc } from "../../core/time/scales";
import { apparentPositions, DRAWN_BODIES, drawnPositions, SCENE_OBJECTS, worldPositions } from "./positions";
import { C_KM_S } from "../../core/constants";
import { withLandings } from "../../core/landings";

const dir = new URL("../../../public/ephem/", import.meta.url);

function realEphemeris(): Ephemeris {
  const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
  return createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
}

describe("bodies", () => {
  it("VN-SCN-001: the Sun, the eight planets and the Moon, with true mean radii from the constants table", () => {
    expect(DRAWN_BODIES.map((b) => b.name)).toEqual([
      "Sun",
      "Mercury",
      "Venus",
      "Earth",
      "Moon",
      "Mars",
      "Jupiter",
      "Saturn",
      "Uranus",
      "Neptune",
    ]);
    for (const b of DRAWN_BODIES) expect(b.radiusKm).toBe(BODIES[b.horizonsId].radiusKm);
  });

  it("VN-SCN-001: world positions are the ephemeris states mapped to the scene frame (ecliptic z up to y up)", () => {
    const states: Record<number, number[]> = { 10: [0, 0, 0], 399: [1e8, 2e7, 3e3] };
    const eph = {
      has: (id: number) => id > 0,
      state(id: number, _t: number, out: Float64Array, o = 0) {
        const s = states[id];
        if (!s) return "loading";
        out[o] = s[0]!;
        out[o + 1] = s[1]!;
        out[o + 2] = s[2]!;
        return "ok";
      },
    } as unknown as Ephemeris;
    const out = new Float64Array(3 * SCENE_OBJECTS.length);
    const ok = new Uint8Array(SCENE_OBJECTS.length);
    const outside = new Uint8Array(SCENE_OBJECTS.length);
    expect(worldPositions(eph, 0, out, ok, outside)).toBe(2);
    // VN-EPH-007: an object the ephemeris does not hold is outside, not loading.
    const craft = SCENE_OBJECTS.findIndex((o) => o.kind === "spacecraft");
    expect([ok[craft], outside[craft]]).toEqual([0, 1]);
    const e = DRAWN_BODIES.findIndex((b) => b.horizonsId === 399);
    expect([...out.subarray(3 * e, 3 * e + 3)]).toEqual([1e8, 3e3, -2e7]);
    expect(ok[e]).toBe(1);
    expect(ok[DRAWN_BODIES.findIndex((b) => b.horizonsId === 499)]).toBe(0);
  });

  it("VN-SCN-012: as seen from Earth, Neptune is drawn where it was one light-time ago; Earth and the stars stay", async () => {
    const eph = realEphemeris();
    const t = parseUtc("2026-06-01T00:00:00Z");
    await eph.load(t);
    await eph.load(t - 86_400);
    const n = SCENE_OBJECTS.length;
    const out = new Float64Array(3 * n);
    const ok = new Uint8Array(n);
    worldPositions(eph, t, out, ok);
    const before = out.slice();
    expect(apparentPositions(eph, t, out, ok)).toBeGreaterThan(5);
    const at = (a: Float64Array, i: number) => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
    const e = SCENE_OBJECTS.findIndex((o) => o.id === 399);
    const nep = SCENE_OBJECTS.findIndex((o) => o.id === 899);
    expect(at(out, e)).toEqual(at(before, e));
    // its drawn place is c tau from Earth, tau 4.0 to 4.3 hours (VN-INF-015), and it moved by Neptune's motion over tau
    const d = Math.hypot(...at(out, nep).map((x, k) => x - at(out, e)[k]!));
    const tau = d / C_KM_S;
    expect(tau / 3600).toBeGreaterThan(4);
    expect(tau / 3600).toBeLessThan(4.3);
    const moved = Math.hypot(...at(out, nep).map((x, k) => x - at(before, nep)[k]!));
    expect(moved / tau).toBeGreaterThan(5);
    expect(moved / tau).toBeLessThan(6);
    for (let i = 0; i < n; i++) if (SCENE_OBJECTS[i]!.kind === "star") expect(at(out, i)).toEqual(at(before, i));
  });

  it("VN-EPH-011: an orbiter outside its span is placed on its illustrative orbit and flagged, never as exact", () => {
    const lro = SCENE_OBJECTS.findIndex((o) => o.id === -85);
    const jwst = SCENE_OBJECTS.findIndex((o) => o.id === -170);
    const eph = {
      has: (id: number) => id === -85 || id === -170,
      state: () => "outside",
      illustrative(id: number, _t: number, out: Float64Array) {
        if (id !== -85) return "outside";
        out.set([1, 2, 3, 0, 0, 0]);
        return "ok";
      },
    } as unknown as Ephemeris;
    const n = SCENE_OBJECTS.length;
    const out = new Float64Array(3 * n);
    const ok = new Uint8Array(n);
    const outside = new Uint8Array(n);
    const ill = new Uint8Array(n);
    expect(worldPositions(eph, 0, out, ok, outside, ill)).toBe(1);
    expect([ok[lro], outside[lro], ill[lro]]).toEqual([1, 0, 1]);
    expect([...out.subarray(3 * lro, 3 * lro + 3)]).toEqual([1, 3, -2]);
    expect([ok[jwst], outside[jwst], ill[jwst]]).toEqual([0, 1, 0]);
  });

  it("VN-SCN-001: every drawn body has a position from public/ephem at 2026-01-01", async () => {
    const eph = realEphemeris();
    const t = parseUtc("2026-01-01T00:00:00Z");
    await eph.load(t);
    const out = new Float64Array(3 * SCENE_OBJECTS.length);
    const ok = new Uint8Array(SCENE_OBJECTS.length);
    worldPositions(eph, t, out, ok);
    expect([...ok.subarray(0, DRAWN_BODIES.length)].every((x) => x === 1)).toBe(true);
    // Earth about 1 AU from the Sun, the Moon about 384 000 km from Earth (sanity, not accuracy: ephem:check does that).
    const at = (id: number) => 3 * DRAWN_BODIES.findIndex((b) => b.horizonsId === id);
    const d = (i: number, j: number) =>
      Math.hypot(out[i]! - out[j]!, out[i + 1]! - out[j + 1]!, out[i + 2]! - out[j + 2]!);
    expect(d(at(399), at(10)) / 1.496e8).toBeCloseTo(0.98, 1);
    expect(d(at(301), at(399))).toBeGreaterThan(356_000);
    expect(d(at(301), at(399))).toBeLessThan(407_000);
  });

  it("VN-EXT-029, VN-SCL-002: a landing site stays on its body's drawn surface in true and exaggerated scale", async () => {
    const eph = withLandings(realEphemeris());
    const t = parseUtc("2026-01-01T00:00:00");
    await eph.load(t, [499]);
    const n = SCENE_OBJECTS.length;
    const truth = new Float64Array(3 * n);
    const ok = new Uint8Array(n);
    worldPositions(eph, t, truth, ok);
    const i = SCENE_OBJECTS.findIndex((o) => o.name === "Perseverance");
    const m = SCENE_OBJECTS.findIndex((o) => o.id === 499);
    expect(ok[i]).toBe(1);
    for (const amount of [0, 1]) {
      const world = new Float64Array(3 * n);
      const radius = new Float64Array(n);
      drawnPositions(amount, truth, Uint8Array.from(ok), world, radius);
      const d = Math.hypot(
        world[3 * i]! - world[3 * m]!,
        world[3 * i + 1]! - world[3 * m + 1]!,
        world[3 * i + 2]! - world[3 * m + 2]!,
      );
      expect(d / radius[m]!).toBeCloseTo(1, 9);
    }
  });
});
