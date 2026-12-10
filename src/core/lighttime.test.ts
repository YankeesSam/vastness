import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM, C_KM_S } from "./constants";
import { createEphemeris, type Ephemeris, type EphemerisManifest } from "./ephem/ephemeris";
import {
  decimalYear,
  emittedText,
  lightTime,
  LY_KM,
  RADIO_FROM,
  sphereRadiusKm,
  starLy,
  starsReached,
} from "./lighttime";
import { LY_PC, NEIGHBOURS } from "./neighbours";
import { PC_KM } from "./sky/gaia";
import { parseUtc } from "./time/scales";

// T-220: light travel (VN-INF-015, VN-INF-016, VN-SCN-013), on the shipped ephemeris (F3) and SIMBAD's distances.

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const ephemeris = () => createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));

async function tauFromEarth(eph: Ephemeris, id: number, t: number) {
  await eph.load(t, [399, id]);
  await eph.load(t - 2 * 86_400, [id]);
  const earth = new Float64Array(6);
  expect(eph.state(399, t, earth)).toBe("ok");
  const out = new Float64Array(6);
  const r = lightTime(eph, id, t, earth, out);
  return { ...r, earth, out };
}

describe("light-time (VN-INF-015)", () => {
  it("VN-INF-015: the retarded position is c tau from Earth to 1 microsecond", async () => {
    const eph = ephemeris();
    const t = parseUtc("2026-06-01T00:00:00Z");
    const { status, tau, earth, out } = await tauFromEarth(eph, 899, t);
    expect(status).toBe("ok");
    const d = Math.hypot(out[0]! - earth[0]!, out[1]! - earth[1]!, out[2]! - earth[2]!);
    expect(Math.abs(d / C_KM_S - tau)).toBeLessThan(1e-6);
    // VN-INF-015: Neptune in 2026 is 4.0 to 4.3 light-hours from Earth
    expect(tau / 3600).toBeGreaterThan(4.0);
    expect(tau / 3600).toBeLessThan(4.3);
    // and the retarded place differs from the instantaneous one by Neptune's motion over tau (about 5.4 km/s)
    const now = new Float64Array(6);
    eph.state(899, t, now);
    const moved = Math.hypot(now[0]! - out[0]!, now[1]! - out[1]!, now[2]! - out[2]!);
    expect(moved / tau).toBeGreaterThan(5);
    expect(moved / tau).toBeLessThan(6);
  });

  it("VN-INF-015: Voyager 1 is one light-day from Earth in mid-November 2026 (NASA JPL)", async () => {
    const eph = ephemeris();
    const { status, tau } = await tauFromEarth(eph, -31, parseUtc("2026-11-15T00:00:00Z"));
    expect(status).toBe("ok");
    expect(Math.abs(tau / 3600 - 24)).toBeLessThan(0.1);
  });

  it("VN-INF-015: the Sun from Earth is about 8.3 minutes (1 AU / c = 499.005 s)", async () => {
    const eph = ephemeris();
    const { tau } = await tauFromEarth(eph, 10, parseUtc("2026-03-20T00:00:00Z"));
    expect(Math.abs(tau - AU_KM / C_KM_S)).toBeLessThan(0.02 * 499.005);
  });
});

describe("the year a star sees (VN-INF-016)", () => {
  it("VN-INF-016: Proxima Centauri at mid-2026 sees 2022", () => {
    const proxima = NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!;
    expect(starLy(proxima)).toBeCloseTo(4.25, 2);
    expect(emittedText(parseUtc("2026-07-01T00:00:00Z"), starLy(proxima))).toBe("2022");
  });

  it("VN-INF-016: a calendar year CE or BCE, years ago past 10,000", () => {
    const t = parseUtc("2026-07-01T00:00:00Z");
    expect(decimalYear(t)).toBeCloseTo(2026.5, 2);
    expect(emittedText(t, 250)).toBe("1776");
    expect(emittedText(t, 2026)).toBe("1 BCE"); // 2026.5 - 2026 = year 0.5: astronomical year 0
    expect(emittedText(t, 2500)).toBe("475 BCE"); // 2026.5 - 2500 = -473.5: year -474
    expect(emittedText(t, 26_000)).toBe("about 26,000 years ago");
  });
});

describe("light spheres (VN-SCN-013)", () => {
  it("VN-SCN-013: a light-year is c times a Julian year, and the parsec table agrees", () => {
    expect(LY_KM).toBeCloseTo(9.4607304725808e12, -2);
    expect(PC_KM / LY_KM).toBeCloseTo(LY_PC, 6);
  });

  it("VN-SCN-013: the radio bubble at 2026-08-01 is 90 light-years, with Proxima reached in late 1940", () => {
    const t = parseUtc("2026-08-01T00:00:00Z");
    expect(sphereRadiusKm(t, RADIO_FROM) / LY_KM).toBeCloseTo(90, 1);
    expect(sphereRadiusKm(RADIO_FROM - 1, RADIO_FROM)).toBe(0);
    const reached = starsReached(t, RADIO_FROM);
    expect(reached[0]!.name).toBe("Proxima Centauri");
    expect(decimalYear(reached[0]!.at)).toBeCloseTo(1936.58 + 4.25, 1);
    for (let i = 1; i < reached.length; i++) expect(reached[i]!.ly).toBeGreaterThanOrEqual(reached[i - 1]!.ly);
    expect(reached.every((r) => r.ly <= 90)).toBe(true);
    // every named star within 90 ly that is not a companion is in the list
    const within = NEIGHBOURS.filter((s) => s.primary === undefined && starLy(s) < 89.9).length;
    expect(reached.filter((r) => NEIGHBOURS.some((s) => s.id === r.id)).length).toBe(within);
    expect(starsReached(t, t)).toEqual([]);
  });
});
