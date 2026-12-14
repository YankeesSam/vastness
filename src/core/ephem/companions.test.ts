import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM, BODIES } from "../constants";
import { EARTH_TURNING, pathPoint, type StateOf } from "../pathframe";
import { parseUtc } from "../time/scales";
import { createEphemeris, type EphemerisManifest } from "./ephemeris";

// T-243 (VN-CAT-013) and T-275 (VN-SCN-024) on the shipped ephemeris (F3).

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const YEAR = 365.25 * 86400;

async function loaded(ids: number[], from: number, to: number) {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  for (let t = from; t <= to; t += 5 * YEAR) await eph.load(t, ids);
  await eph.load(to, ids);
  return eph;
}

describe("Earth's companions and the Sun's wobble on F3", () => {
  it("VN-CAT-013: Kamo'oalewa stays within about 0.3 AU of Earth in the frame turning with Earth, looping round it", async () => {
    const from = parseUtc("2000-01-01T00:00:00Z");
    const to = parseUtc("2030-01-01T00:00:00Z");
    const eph = await loaded([399, 20469219], from, to);
    const stateOf: StateOf = (i, t, out, o) => eph.state(i, t, out, o) === "ok";
    const p = new Float64Array(3);
    let ahead = 0;
    let behind = 0;
    for (let t = from; t <= to; t += 5 * 86400) {
      expect(pathPoint(stateOf, 20469219, t, EARTH_TURNING, p)).toBe(true);
      // Horizons puts its farthest at 0.3000 AU in 2000-2030 (about 117 lunar distances)
      expect(Math.hypot(p[0]!, p[1]!, p[2]!) / AU_KM).toBeLessThan(0.301);
      if (p[1]! > 0) ahead++;
      else behind++;
    }
    // a quasi-moon: each year it is both ahead of and behind Earth along the orbit
    expect(ahead).toBeGreaterThan(100);
    expect(behind).toBeGreaterThan(100);
  });

  it("VN-CAT-013: the Earth Trojans Ushas and 2020 XL5 lead Earth (ahead along its orbit) over 2000-2030", async () => {
    const from = parseUtc("2000-01-01T00:00:00Z");
    const to = parseUtc("2030-01-01T00:00:00Z");
    const eph = await loaded([399, 20706765, 20614689], from, to);
    const stateOf: StateOf = (i, t, out, o) => eph.state(i, t, out, o) === "ok";
    const p = new Float64Array(3);
    for (const id of [20706765, 20614689]) {
      let sum = 0;
      let n = 0;
      for (let t = from; t <= to; t += 30 * 86400) {
        expect(pathPoint(stateOf, id, t, EARTH_TURNING, p)).toBe(true);
        sum += Math.atan2(p[1]!, p[0]! + AU_KM); // angle from the Sun, Earth at 0
        n++;
      }
      expect(sum / n, String(id)).toBeGreaterThan(0);
    }
  });

  it("VN-SCN-024: the barycentre stays within 2.3 solar radii of the Sun's centre over 1900-2100", async () => {
    const from = parseUtc("1900-01-02T00:00:00Z");
    const to = parseUtc("2099-12-31T00:00:00Z");
    const eph = await loaded([0], from, to);
    const s = new Float64Array(6);
    let max = 0;
    for (let t = from; t <= to; t += 30 * 86400) {
      expect(eph.state(0, t, s)).toBe("ok");
      max = Math.max(max, Math.hypot(s[0]!, s[1]!, s[2]!));
    }
    const rSun = BODIES[10].radiusKm;
    expect(max / rSun).toBeLessThan(2.3);
    expect(max / rSun).toBeGreaterThan(1.5); // it does leave the Sun's disc (2.2 R near 1990)
  });
});
