import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "../ephem/ephemeris";
import { calendarToJd, parseUtc, tdbFromJd } from "../time/scales";
import {
  apparentGeocentric,
  bodyAltAz,
  equatorialToHorizontal,
  gmst,
  refraction,
  starAltAz,
  type StateFn,
} from "./ground";

// T-248 (VN-SCN-016): topocentric altitude and azimuth at apparent places. References: J. Meeus, Astronomical
// Algorithms (2nd ed., 1998), examples 12.a, 12.b (sidereal time), 13.b (horizontal coordinates), 25.b (the Sun's
// apparent place), 47.a (the Moon's) and 23.a (a star's); the NOAA Solar Calculator's algorithm (NOAA GML,
// NOAA_Solar_Calculations_day.xls), written out independently below. Ephemeris: F3 (public/ephem).

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const DEG = Math.PI / 180;

async function stateAt(t: number): Promise<StateFn> {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  await eph.load(t, [399, 301, 499, 599]);
  return (id, tt, out) => {
    if (id === 10) {
      out.fill(0, 0, 6);
      return true;
    }
    return eph.state(id, tt, out) === "ok";
  };
}

/** The difference of two angles in degrees, wrapped to [-180, 180). */
const dAng = (a: number, b: number): number => ((((a - b) % 360) + 540) % 360) - 180;

/** NOAA Solar Calculator (spreadsheet version): the Sun's elevation without refraction, degrees. */
function noaaElevation(iso: string, lat: number, lon: number): number {
  const ms = Date.parse(iso);
  const jd = ms / 86_400_000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(M * DEG) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * DEG) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * DEG) * 0.000289;
  const appLong = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * DEG);
  const meanObliq = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const obliq = meanObliq + 0.00256 * Math.cos((125.04 - 1934.136 * T) * DEG);
  const decl = Math.asin(Math.sin(obliq * DEG) * Math.sin(appLong * DEG));
  const y = Math.tan((obliq / 2) * DEG) ** 2;
  const eqTime =
    (4 *
      (y * Math.sin(2 * L0 * DEG) -
        2 * e * Math.sin(M * DEG) +
        4 * e * y * Math.sin(M * DEG) * Math.cos(2 * L0 * DEG) -
        0.5 * y * y * Math.sin(4 * L0 * DEG) -
        1.25 * e * e * Math.sin(2 * M * DEG))) /
    DEG;
  const minutes = (ms % 86_400_000) / 60_000;
  const tst = (((minutes + eqTime + 4 * lon) % 1440) + 1440) % 1440;
  const ha = tst / 4 < 0 ? tst / 4 + 180 : tst / 4 - 180;
  const cosZ = Math.sin(lat * DEG) * Math.sin(decl) + Math.cos(lat * DEG) * Math.cos(decl) * Math.cos(ha * DEG);
  return 90 - Math.acos(cosZ) / DEG;
}

describe("ground view core", () => {
  it("VN-SCN-016: mean sidereal time at Greenwich, Meeus 12.a and 12.b (within 0.01 s)", () => {
    const s = (rad: number) => ((((rad / (2 * Math.PI)) * 86400) % 86400) + 86400) % 86400;
    // 1987-04-10 0h UT: 13h10m46.3668s
    expect(Math.abs(s(gmst(2446895.5)) - (13 * 3600 + 10 * 60 + 46.3668))).toBeLessThan(0.01);
    // 1987-04-10 19:21:00 UT: 8h34m57.0896s
    const jd = calendarToJd(1987, 4, 10, 19 * 3600 + 21 * 60);
    expect(Math.abs(s(gmst(jd)) - (8 * 3600 + 34 * 60 + 57.0896))).toBeLessThan(0.01);
  });

  it("VN-SCN-016: equatorial to horizontal, Meeus 13.b (Venus from Washington), within 0.001 deg", () => {
    const gast = (8 + 34 / 60 + 56.853 / 3600) * 15 * DEG;
    const h = equatorialToHorizontal(347.3193375 * DEG, -6.719892 * DEG, gast, { lat: 38.921389, lon: -77.065556 });
    expect(Math.abs(h.alt - 15.1249)).toBeLessThan(0.001);
    // Meeus counts azimuth from the south (68.0337); ours is from north through east
    expect(Math.abs(dAng(h.az, 68.0337 + 180))).toBeLessThan(0.001);
  });

  it("VN-SCN-016: the Sun's apparent place, Meeus 25.b (1992-10-13 0h TD), within 0.01 deg", async () => {
    const t = tdbFromJd(2448908.5);
    const sun = apparentGeocentric(await stateAt(t), 10, t)!;
    expect(Math.abs(dAng(sun.ra / DEG, 198.378178))).toBeLessThan(0.01);
    expect(Math.abs(sun.dec / DEG - -7.783871)).toBeLessThan(0.01);
  });

  it("VN-SCN-016: the Moon's apparent place, Meeus 47.a (1992-04-12 0h TD), within 0.3 deg (and 0.01 achieved)", async () => {
    const t = tdbFromJd(2448724.5);
    const moon = apparentGeocentric(await stateAt(t), 301, t)!;
    expect(Math.abs(dAng(moon.ra / DEG, 134.68847))).toBeLessThan(0.01);
    expect(Math.abs(moon.dec / DEG - 13.768368)).toBeLessThan(0.01);
    // Meeus's truncated lunar series against DE440 (and the light-time): tens of km
    expect(Math.abs(moon.distance - 368409.7)).toBeLessThan(50);
  });

  it("VN-SCN-016: the Sun's altitude against the NOAA solar calculator within 0.1 deg", async () => {
    const cases: [string, number, number][] = [
      ["2024-06-21T16:58:00Z", 40.7128, -74.006], // New York, local noon in June
      ["2024-12-21T14:00:00Z", 40.7128, -74.006], // New York, winter morning
      ["2025-03-20T02:00:00Z", -33.8688, 151.2093], // Sydney, equinox
      ["2024-06-21T22:00:00Z", 69.6492, 18.9553], // Tromso, midnight sun near the horizon
      ["2026-09-01T06:30:00Z", 51.4779, -0.0015], // Greenwich, morning
    ];
    for (const [iso, lat, lon] of cases) {
      const t = parseUtc(iso);
      const sun = bodyAltAz(await stateAt(t), 10, { lat, lon }, t)!;
      expect(Math.abs(sun.alt - noaaElevation(iso, lat, lon)), iso).toBeLessThan(0.1);
    }
    // the Sun stands above the south horizon at noon in New York in June
    const t = parseUtc("2024-06-21T16:58:00Z"); // true solar noon about 16:57:40 UTC
    const noon = bodyAltAz(await stateAt(t), 10, { lat: 40.7128, lon: -74.006 }, t)!;
    expect(noon.alt).toBeGreaterThan(70);
    expect(Math.abs(dAng(noon.az, 180))).toBeLessThan(5);
  });

  it("VN-SCN-016: the Moon's topocentric altitude from Meeus 47.a's place and his parallax (ch. 40) within 0.3 deg", async () => {
    // 1992-04-12 0h TD; ΔT = 59 s (Meeus): UT = 23:59:01 on the 11th. Observer: Palomar (Meeus 40.a).
    const t = tdbFromJd(2448724.5);
    const place = { lat: 33.356111, lon: -116.8625, height: 1.706 };
    const jdUt = 2448724.5 - 59 / 86400;
    // Meeus 12.4 mean sidereal time plus the nutation in RA (47.a: dpsi = +0.004610 deg, eps = 23.440636 deg)
    const T = (jdUt - 2451545) / 36525;
    const theta0 = 280.46061837 + 360.98564736629 * (jdUt - 2451545) + 0.000387933 * T * T - (T * T * T) / 38710000;
    const gast = theta0 + 0.00461 * Math.cos(23.440636 * DEG);
    const H = (gast + place.lon - 134.68847) * DEG;
    const dec = 13.768368 * DEG;
    // Meeus 40: geocentric distance, parallax, topocentric declination and hour angle
    const u = Math.atan(0.99664719 * Math.tan(place.lat * DEG));
    const rs = 0.99664719 * Math.sin(u) + ((place.height * 1000) / 6378140) * Math.sin(place.lat * DEG);
    const rc = Math.cos(u) + ((place.height * 1000) / 6378140) * Math.cos(place.lat * DEG);
    const sinPi = 6378.14 / 368409.7;
    const dA = Math.atan2(-rc * sinPi * Math.sin(H), Math.cos(dec) - rc * sinPi * Math.cos(H));
    const decT = Math.atan2((Math.sin(dec) - rs * sinPi) * Math.cos(dA), Math.cos(dec) - rc * sinPi * Math.cos(H));
    const Ht = H - dA;
    const phi = place.lat * DEG;
    const altRef = Math.asin(Math.sin(phi) * Math.sin(decT) + Math.cos(phi) * Math.cos(decT) * Math.cos(Ht)) / DEG;
    const moon = bodyAltAz(await stateAt(t), 301, place, t)!;
    expect(Math.abs(moon.alt - altRef)).toBeLessThan(0.3);
  });

  it("VN-SCN-016: a star's apparent place, Meeus 23.a (theta Persei for 2028-11-13.19 TD) within 0.01 deg, no proper motion", async () => {
    const t = tdbFromJd(2462088.69);
    const st = await stateAt(t);
    const s = starAltAz(41.0499417, 49.2284667, { lat: 0, lon: 0 }, t, st);
    expect(Math.abs(dAng(s.ra / DEG, 41.5599646))).toBeLessThan(0.01);
    expect(Math.abs(s.dec / DEG - 49.3520685)).toBeLessThan(0.01);
  });

  it("refraction is about 34 arcmin at the horizon and zero overhead (Saemundsson, optional)", () => {
    expect(refraction(0)).toBeGreaterThan(0.45);
    expect(refraction(0)).toBeLessThan(0.6);
    expect(refraction(90)).toBeLessThan(0.001);
    expect(refraction(-5)).toBe(0);
  });
});
