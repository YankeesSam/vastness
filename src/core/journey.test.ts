import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { journeyFacts, heliocentricSpeedKmS, PARKER_PERIHELION_WINDOW, travelYears, yearsText } from "./journey";
import { NEIGHBOURS, neighbourPc, LY_PC } from "./neighbours";
import { parseUtc } from "./time/scales";

// T-143 (VN-SCL-006): the walkthrough to the nearest star compares light, Voyager 1 and Parker Solar Probe, with the
// speeds taken from the shipped ephemeris (F3) and the distances from SIMBAD (data/neighbours.json).

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const ephemeris = () => createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));

describe("journey to the nearest star (VN-SCL-006)", () => {
  it("VN-SCL-006: Voyager 1 moves out at about 17 km/s relative to the Sun (NASA Voyager mission status)", async () => {
    const eph = ephemeris();
    const t = parseUtc("2026-12-03T00:00:00Z");
    await eph.load(t, [10, -31]);
    const v = heliocentricSpeedKmS(eph, -31, t);
    expect(v).not.toBeNull();
    expect(Math.abs(v! - 17.0)).toBeLessThan(0.2);
  });

  it("VN-SCL-006: Parker Solar Probe's peak speed is found at its 2024-12-24 perihelion, about 192 km/s (NASA)", async () => {
    const f = await journeyFacts(ephemeris(), parseUtc("2026-12-03T00:00:00Z"));
    // NASA, 2024-12-27: "430,000 miles per hour" (192.2 km/s) at the closest approach of 2024-12-24
    expect(Math.abs(f.parkerKmS - 192.2) / 192.2).toBeLessThan(0.01);
    expect(f.parkerAt).toBeGreaterThan(PARKER_PERIHELION_WINDOW.start);
    expect(f.parkerAt).toBeLessThan(PARKER_PERIHELION_WINDOW.end);
  });

  it("VN-SCL-006: distances from SIMBAD and travel times from the speeds, not typed in", async () => {
    const f = await journeyFacts(ephemeris(), parseUtc("2026-12-03T00:00:00Z"));
    const proxima = NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!;
    expect(f.proximaLy).toBeCloseTo(neighbourPc(proxima) * LY_PC, 10);
    expect(f.proximaLy).toBeCloseTo(4.25, 2);
    expect(f.alphaLy).toBeGreaterThan(f.proximaLy);
    // a light-year takes light a year
    expect(travelYears(f.proximaLy, 299_792.458)).toBeCloseTo(f.proximaLy, 10);
    // about 73,000 to 76,000 years for Voyager 1 at its present speed
    const voyager = travelYears(f.proximaLy, f.voyagerKmS);
    expect(voyager).toBeGreaterThan(73_000);
    expect(voyager).toBeLessThan(76_000);
    const parker = travelYears(f.proximaLy, f.parkerKmS);
    expect(parker).toBeGreaterThan(6_000);
    expect(parker).toBeLessThan(7_000);
  });

  it("VN-SCL-006: outside Voyager 1's coverage the nearest covered time is used", async () => {
    const f = await journeyFacts(ephemeris(), parseUtc("1950-01-01T00:00:00Z"));
    expect(f.voyagerKmS).toBeGreaterThan(10);
  });

  it("VN-SCL-006: years written for reading", () => {
    expect(yearsText(4.2465)).toBe("4.25 years");
    expect(yearsText(74_312)).toBe("about 74,000 years");
    expect(yearsText(6_612)).toBe("about 6,600 years");
  });
});
