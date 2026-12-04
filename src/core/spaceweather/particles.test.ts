import { describe, expect, it } from "vitest";
import { AU_KM } from "../constants";
import {
  CME_STRIDE,
  cmeCloud,
  flareGlow,
  FRONT_SHARE,
  SUN_OMEGA,
  windParcels,
  writeCme,
  writeWind,
  WIND_STRIDE,
} from "./particles";

describe("space weather particles (T-125)", () => {
  it("VN-EXT-022: a CME cloud is seeded, keeps within its cone and front, and is brightest at its leading edge", () => {
    const n = 400;
    const p = cmeCloud(n, 7);
    expect(cmeCloud(n, 7)).toEqual(p);
    expect(cmeCloud(n, 8)).not.toEqual(p);
    const pos = new Float32Array(3 * n);
    const glow = new Float32Array(n);
    const axis = [0, 0, 1];
    const half = (30 * Math.PI) / 180;
    const rKm = 0.5 * AU_KM;
    expect(writeCme(p, n, axis, half, rKm, 0.5, 1.3, 0.4, pos, glow, 0)).toBe(n);
    let front = 0;
    let frontGlow = 0;
    let bodyGlow = 0;
    for (let i = 0; i < n; i++) {
      const x = pos[3 * i]!;
      const y = pos[3 * i + 1]!;
      const z = pos[3 * i + 2]!;
      const r = Math.hypot(x, y, z);
      expect(r).toBeLessThanOrEqual(rKm * 1.031);
      // within the half-angle and the turbulence (5 percent of it)
      expect(Math.acos(z / r)).toBeLessThanOrEqual(half * 1.051);
      if (r > 0.88 * rKm) {
        front++;
        frontGlow += glow[i]!;
      } else bodyGlow += glow[i]!;
    }
    expect(front / n).toBeGreaterThan(FRONT_SHARE - 0.05);
    // the leading edge carries most of the light
    expect(frontGlow).toBeGreaterThan(3 * bodyGlow);
    expect(p.length).toBe(CME_STRIDE * n);
  });

  it("VN-EXT-022: the cloud turns with its axis", () => {
    const n = 50;
    const p = cmeCloud(n, 3);
    const pos = new Float32Array(3 * n);
    const glow = new Float32Array(n);
    writeCme(p, n, [1, 0, 0], 0.2, 1e7, 1, 0, 2, pos, glow, 0);
    for (let i = 0; i < n; i++) expect(pos[3 * i]!).toBeGreaterThan(0.3 * 1e7 * Math.cos(0.22));
  });

  it("VN-EXT-022: a flare brightens over 10 minutes and fades within its 2 hours, an X flare brightest", () => {
    expect(flareGlow("X8.7", -60)).toBe(0);
    expect(flareGlow("X8.7", 300)).toBeCloseTo(0.5, 6);
    expect(flareGlow("X8.7", 600)).toBeCloseTo(1, 6);
    expect(flareGlow("X8.7", 7200)).toBeLessThan(0.05);
    expect(flareGlow("M2.0", 600)).toBeLessThan(flareGlow("X1.0", 600));
    expect(flareGlow("C5.0", 600)).toBeLessThan(flareGlow("M2.0", 600));
    expect(flareGlow(null, 600)).toBeGreaterThan(0);
  });

  it("VN-EXT-022: wind parcels move out at the wind speed", () => {
    const n = 64;
    const p = windParcels(n, 8, 1);
    expect(p.length).toBe(WIND_STRIDE * n);
    const a = new Float32Array(3 * n);
    const b = new Float32Array(3 * n);
    const g = new Float32Array(n);
    const r0 = 5e6;
    const rMax = 3 * AU_KM;
    const t = 7.8e8;
    writeWind(p, n, t, 400, r0, rMax, a, g);
    writeWind(p, n, t + 3600, 400, r0, rMax, b, g);
    let checked = 0;
    for (let i = 0; i < n; i++) {
      const ra = Math.hypot(a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!);
      const rb = Math.hypot(b[3 * i]!, b[3 * i + 1]!, b[3 * i + 2]!);
      if (rb < ra) continue; // wrapped round to the Sun
      expect(rb - ra).toBeCloseTo(400 * 3600, -3);
      checked++;
    }
    expect(checked).toBeGreaterThan(n - 3);
  });

  it("VN-EXT-022: a stream traces the Parker spiral: about 47 degrees from radial at 1 AU for a 400 km/s wind", () => {
    // Parker (1958): tan psi = Omega r / v; with the sidereal rate 14.18 deg/day, r = 1 AU and v = 400 km/s,
    // psi = 46.7 degrees (the textbook "about 45 degrees at Earth" garden-hose angle)
    const v = 400;
    const r0 = 0;
    const rMax = 2 * AU_KM;
    const n = 2;
    const p = new Float32Array([0, 0, 0.5, 0, 0, 0.5 + 0.001]);
    const pos = new Float32Array(3 * n);
    const g = new Float32Array(n);
    // place the first parcel at 1 AU: find t with the travelled fraction putting phase 0.5 at r = 1 AU
    const P = (rMax - r0) / v;
    const t = 0.0 * P; // travelled 0: r = 0.5 rMax = 1 AU
    writeWind(p, n, t, v, r0, rMax, pos, g);
    const x0 = pos[0]!;
    const y0 = pos[1]!;
    const z0 = pos[2]!;
    const x1 = pos[3]!;
    const y1 = pos[4]!;
    const z1 = pos[5]!;
    const r = Math.hypot(x0, y0, z0);
    expect(r / AU_KM).toBeCloseTo(1, 6);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const along = (dx * x0 + dy * y0 + dz * z0) / r / Math.hypot(dx, dy, dz);
    const psi = (Math.acos(along) * 180) / Math.PI;
    const expected = (Math.atan((SUN_OMEGA * AU_KM) / v) * 180) / Math.PI;
    expect(expected).toBeCloseTo(46.7, 0);
    // the source lies on the solar equator (7.25 deg from the ecliptic), so the angle is near the planar one
    expect(Math.abs(psi - expected)).toBeLessThan(0.5);
  });
});
