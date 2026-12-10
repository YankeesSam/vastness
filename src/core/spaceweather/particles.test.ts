import { describe, expect, it } from "vitest";
import { AU_KM } from "../constants";
import {
  billboardRoll,
  cmeBubble,
  flareGlow,
  SUN_OMEGA,
  windParcels,
  writeWind,
  writeWindStreaks,
  WIND_STRIDE,
} from "./particles";

describe("space weather particles (T-125)", () => {
  it("VN-EXT-022 (T-205): a CME bubble's front is at the front distance and its sides touch the cone", () => {
    for (const half of [0.1, 0.5, 1.2, 1.55]) {
      const r = 3e7;
      const b = cmeBubble(r, half);
      expect(b.centreKm + b.radiusKm).toBeCloseTo(r, 3);
      // tangent to the cone's lines from the Sun's centre: sin(half) = radius / centre
      expect(b.radiusKm / b.centreKm).toBeCloseTo(Math.sin(half), 12);
    }
    // a narrow CME is a small bubble near its front, a wide (halo) one fills half the distance
    expect(cmeBubble(1e7, 0.1).radiusKm).toBeLessThan(0.1 * 1e7);
    expect(cmeBubble(1e7, Math.PI / 2).radiusKm).toBeCloseTo(0.5e7, 3);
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

  it("VN-EXT-022 (T-206): each wind parcel is a streak: its head where the parcel is, its tail sunward on its stream, fading out", () => {
    const n = 40;
    const p = windParcels(n, 8, 5);
    const head = new Float32Array(3 * n);
    const g = new Float32Array(n);
    const pos = new Float32Array(6 * n);
    const glow = new Float32Array(2 * n);
    const r0 = 3e6;
    const rMax = 2 * AU_KM;
    const t = 7.8e8;
    const L = 0.03 * AU_KM;
    writeWind(p, n, t, 450, r0, rMax, head, g);
    writeWindStreaks(p, n, t, 450, r0, rMax, L, pos, glow);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) expect(pos[6 * i + k]).toBe(head[3 * i + k]);
      expect(glow[2 * i]).toBe(g[i]);
      expect(glow[2 * i + 1]).toBe(0);
      const rh = Math.hypot(head[3 * i]!, head[3 * i + 1]!, head[3 * i + 2]!);
      const rt = Math.hypot(pos[6 * i + 3]!, pos[6 * i + 4]!, pos[6 * i + 5]!);
      expect(rt).toBeCloseTo(Math.max(r0, rh - L), -2);
      // on the same stream: the tail's direction is the head's, turned back by the Sun's rotation over its lag
      const c =
        (head[3 * i]! * pos[6 * i + 3]! + head[3 * i + 1]! * pos[6 * i + 4]! + head[3 * i + 2]! * pos[6 * i + 5]!) /
        (rh * rt);
      expect(c).toBeGreaterThan(Math.cos((SUN_OMEGA * L) / 450) - 1e-3);
    }
  });

  it("VN-EXT-022 (T-206): a flare's loops stand up from the Sun: the billboard turns its +y to the radial on screen", () => {
    const right = [1, 0, 0];
    const up = [0, 1, 0];
    expect(billboardRoll([0, 1, 0.3], right, up)).toBeCloseTo(0, 12);
    // radial toward screen right: turn the billboard a quarter turn clockwise
    expect(billboardRoll([1, 0, 0], right, up)).toBeCloseTo(-Math.PI / 2, 12);
    expect(Math.abs(billboardRoll([0, -1, 0], right, up))).toBeCloseTo(Math.PI, 12);
    // straight at the camera there is no "up" on screen: no turn
    expect(billboardRoll([0, 0, 1], right, up)).toBe(0);
  });
});
