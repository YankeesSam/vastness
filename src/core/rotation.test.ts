import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM, C_KM_S } from "./constants";
import { eclipticFromEquatorial } from "./frames";
import { bodyToEcliptic, ROTATING_BODIES, rotationAngles } from "./rotation";

// VN-SCN-009: the IAU rotation models against Horizons (F1, testdata/horizons/rotation-*.json, recorded by
// tools/ephem/record.ts): the sub-observer longitude and latitude Horizons gives for each body seen from the Sun's
// centre (the Sun from Earth's), every 4 years over 2000-2028 and hourly on 2026-11-27. The direction to the observer
// is Horizons' own astrometric RA and Dec, and the body is turned to the time the light left it, so nothing here
// comes from our ephemeris.

const DEG = Math.PI / 180;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** J2000 = 2000-01-01T12:00 TT; TDB - TT under 2 ms is ignored (under 1e-5 degree even for Jupiter). */
const J2000_MS = Date.UTC(2000, 0, 1, 12);

interface Row {
  t: number;
  ra: number;
  dec: number;
  lon: number;
  lat: number;
  deltaAu: number;
}

interface Table {
  west: boolean;
  /** Horizons' listed radii, km: equatorial a and b, polar c. */
  a: number;
  b: number;
  c: number;
  rows: Row[];
}

function table(name: string): Table {
  const r = (
    JSON.parse(readFileSync(new URL(`../../testdata/horizons/${name}.json`, import.meta.url), "utf8")) as {
      result: string;
    }
  ).result;
  const pole = /Target pole\/equ : .*\{(East|West)-longitude positive\}/.exec(r)!;
  const radii = /Target radii {4}: ([\d.]+), ([\d.]+), ([\d.]+) km/.exec(r)!;
  const body = r.slice(r.indexOf("$$SOE") + 5, r.indexOf("$$EOE"));
  const rows = body
    .trim()
    .split("\n")
    .map((line) => {
      const f = line.split(",").map((s) => s.trim());
      const [, y, mo, dd, hh, mm] = /(\d+)-(\w+)-(\d+) (\d+):(\d+)/.exec(f[0]!)!;
      const ms = Date.UTC(Number(y), MONTHS.indexOf(mo!), Number(dd), Number(hh), Number(mm));
      return {
        t: (ms - J2000_MS) / 1000,
        ra: Number(f[3]),
        dec: Number(f[4]),
        lon: Number(f[5]),
        lat: Number(f[6]),
        deltaAu: Number(f[7]),
      };
    });
  return { west: pole[1] === "West", a: Number(radii[1]), b: Number(radii[2]), c: Number(radii[3]), rows };
}

/**
 * Planetodetic latitude, degrees, of a body-fixed point (x, y, z) on the spheroid of equatorial radius a and polar
 * radius c: the latitude of the spheroid's normal through the point, from the nearest point of the meridian ellipse
 * (Eberly's bisection, robust also far below the surface; T-163: a fixed-point iteration as SPICE's RECGEO diverged
 * there, on 67P whose b/a is 0.65).
 */
function geodeticLat(x: number, y: number, z: number, a: number, c: number): number {
  const y0 = Math.hypot(x, y);
  const y1 = Math.abs(z);
  let x0: number;
  let x1: number;
  if (y1 > 0) {
    if (y0 > 0) {
      const r0 = (a / c) ** 2;
      const z0 = y0 / a;
      const z1 = y1 / c;
      let g = z0 * z0 + z1 * z1 - 1;
      let s = 0;
      if (g !== 0) {
        const n0 = r0 * z0;
        let s0 = z1 - 1;
        let s1 = g < 0 ? 0 : Math.hypot(n0, z1) - 1;
        for (let i = 0; i < 200; i++) {
          s = (s0 + s1) / 2;
          if (s === s0 || s === s1) break;
          g = (n0 / (s + r0)) ** 2 + (z1 / (s + 1)) ** 2 - 1;
          if (g > 0) s0 = s;
          else if (g < 0) s1 = s;
          else break;
        }
      }
      x0 = (r0 * y0) / (s + r0);
      x1 = y1 / (s + 1);
    } else {
      x0 = 0;
      x1 = c;
    }
  } else {
    const d = a * a - c * c;
    const q = (a * y0) / d;
    x0 = q < 1 ? a * q : a;
    x1 = q < 1 ? c * Math.sqrt(1 - q * q) : 0;
  }
  return (Math.sign(z) * Math.atan2(x1 / (c * c), x0 / (a * a))) / DEG;
}

/**
 * Our sub-observer longitude (Horizons' sign) and planetodetic latitude for a row, degrees. D-021 (T-137): Horizons
 * takes the point where the line of sight meets the triaxial ellipsoid (a, b, c), then that point's planetodetic
 * latitude on the spheroid (a, a, c) its column notes describe; where b < a the point lies below that spheroid, so on
 * Phobos the latitude swings by 2.6 degrees twice a turn. Reproduced to 1e-6 degree on every body.
 */
function subPoint(id: number, tb: Table, row: Row): { lon: number; lat: number } {
  const m = new Float64Array(9);
  // The body as it was when the light left it.
  expect(bodyToEcliptic(id, row.t - (row.deltaAu * AU_KM) / C_KM_S, m)).toBe(true);
  const cd = Math.cos(row.dec * DEG);
  const toObserver = eclipticFromEquatorial(
    Float64Array.of(-cd * Math.cos(row.ra * DEG), -cd * Math.sin(row.ra * DEG), -Math.sin(row.dec * DEG)),
  );
  // Ecliptic to body-fixed: the transpose.
  const b = [0, 1, 2].map((c) => m[c]! * toObserver[0]! + m[3 + c]! * toObserver[1]! + m[6 + c]! * toObserver[2]!);
  const east = Math.atan2(b[1]!, b[0]!) / DEG;
  const k = 1 / Math.hypot(b[0]! / tb.a, b[1]! / tb.b, b[2]! / tb.c);
  const lat = geodeticLat(k * b[0]!, k * b[1]!, k * b[2]!, tb.a, tb.c);
  return { lon: (((tb.west ? -east : east) % 360) + 360) % 360, lat };
}

const angleDiff = (a: number, b: number) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

function worst(id: number): { lon: number; lat: number } {
  let lon = 0;
  let lat = 0;
  for (const name of [`rotation-${id}`, `rotation-${id}-spin`]) {
    const tb = table(name);
    for (const row of tb.rows) {
      const s = subPoint(id, tb, row);
      // Longitude error measured along the surface (it means nothing near a pole).
      lon = Math.max(lon, angleDiff(s.lon, row.lon) * Math.cos(row.lat * DEG));
      lat = Math.max(lat, Math.abs(s.lat - row.lat));
    }
  }
  return { lon, lat };
}

/**
 * Tolerance, degrees along the surface. Earth's IAU model turns with TDB and leaves out nutation, where Horizons
 * uses ITRF93 (UT1, nutation): 0.08 degree (9 km) seen over 2000-2028.
 */
const TOLERANCE: Record<number, number> = { 399: 0.1 };
const DEFAULT_TOLERANCE = 0.01;
/** T-192: Horizons has no rotation model for Ryugu (its sub-observer columns read n.a.); checked against its kernel. */
const NO_HORIZONS_MODEL = [20162173];
/**
 * T-166: Horizons turns 9P/Tempel 1 by a mix of two kernels. It takes the Deep Impact kernel di_tempel1_v02.tpc's
 * pole (293.80, 72.62) and prime meridian (252.63 + 212.06409 d, given at J2000), but times them from pck00011's
 * BODY1000093_CONSTANTS_JED_EPOCH (2455607.694660, the Stardust NExT flyby), which the Deep Impact kernel does not set:
 * 252.63 - 212.06409 x 4062.694660 = 180.984 at J2000. That fits every row of testdata/horizons/rotation-1000093*.json
 * within 0.01 degree. No published model is in that frame. Ours is the IAU 2015 model, the frame of the Thomas et al.
 * 2013 shape: pole 255, +64.5; meridian through the 350 m crater west of the impact site. It is checked against
 * pck00011 instead.
 */
const HORIZONS_KERNEL_MIX = [1000093];
describe("rotation models", () => {
  it.each(
    ROTATING_BODIES.filter((id) => !NO_HORIZONS_MODEL.includes(id) && !HORIZONS_KERNEL_MIX.includes(id)).map((id) => [
      id,
    ]),
  )("VN-SCN-009: body %i turns as Horizons has it (sub-observer point over 2000-2028 and over 7 hours)", (id) => {
    const w = worst(id);
    const tol = TOLERANCE[id] ?? DEFAULT_TOLERANCE;
    expect(w.lon).toBeLessThan(tol);
    expect(w.lat).toBeLessThan(tol);
  });

  it("VN-SCN-009: Ryugu turns as the Hayabusa2 kernel ryugu_v10.tpc has it (T-192)", () => {
    // BODY2162173_POLE_RA 96.43112, _POLE_DEC -66.38741, _PM 274.16225 + 1131.98280286 d: a 7.6326 h day
    const a = new Float64Array(3);
    expect(rotationAngles(20162173, 0, a)).toBe(true);
    expect(a[0]).toBeCloseTo(96.43112, 9);
    expect(a[1]).toBeCloseTo(-66.38741, 9);
    expect(a[2]).toBeCloseTo(274.16225, 9);
    const b = new Float64Array(3);
    rotationAngles(20162173, 7.6326 * 3600, b);
    expect(angleDiff(b[2]!, a[2]!)).toBeLessThan(0.01);
    rotationAngles(20162173, 86400, b);
    expect(angleDiff(b[2]!, 274.16225 + 1131.98280286)).toBeLessThan(1e-9);
  });

  it("VN-SCN-009, VN-EXT-024: 9P/Tempel 1 turns as pck00011's IAU 2015 model, the 2013 shape's frame (T-166)", () => {
    // BODY1000093_POLE_RA 255, _POLE_DEC 64.5, _PM 69.2 + 212.807 d at JED 2455607.694660 (Stardust NExT)
    const t = (2455607.69466 - 2451545.0) * 86400;
    const a = new Float64Array(3);
    expect(rotationAngles(1000093, t, a)).toBe(true);
    expect(a[0]).toBeCloseTo(255, 9);
    expect(a[1]).toBeCloseTo(64.5, 9);
    expect(angleDiff(a[2]!, 69.2)).toBeLessThan(1e-6);
    rotationAngles(1000093, t + 86400, a);
    expect(angleDiff(a[2]!, 69.2 + 212.807)).toBeLessThan(1e-6);
    // Horizons' meridian, the Deep Impact kernel timed from the Stardust NExT epoch, as the fixture fits it
    expect(angleDiff((252.63 - 212.06409 * 4062.69466) % 360, 180.984)).toBeLessThan(1e-3);
  });

  it("VN-SCN-009: the body frame is a rotation: orthonormal and right-handed, z along the pole", () => {
    const m = new Float64Array(9);
    const a = new Float64Array(3);
    for (const id of ROTATING_BODIES) {
      for (const t of [-3e9, 0, 8.5e8, 3e9]) {
        bodyToEcliptic(id, t, m);
        const col = (c: number) => [m[c]!, m[3 + c]!, m[6 + c]!];
        const dot = (u: number[], v: number[]) => u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!;
        const [x, y, z] = [col(0), col(1), col(2)];
        for (const [u, v, e] of [
          [x, x, 1],
          [y, y, 1],
          [z, z, 1],
          [x, y, 0],
          [y, z, 0],
          [x, z, 0],
        ] as const)
          expect(dot(u, v)).toBeCloseTo(e, 12);
        // x cross y = z
        expect(x[1]! * y[2]! - x[2]! * y[1]!).toBeCloseTo(z[0]!, 12);
        rotationAngles(id, t, a);
        expect(a[2]).toBeGreaterThanOrEqual(0);
        expect(a[2]).toBeLessThan(360);
      }
    }
    expect(bodyToEcliptic(-31, 0, m)).toBe(false);
  });

  it("VN-SCN-009: Earth spins once a sidereal day; Venus and Uranus the other way", () => {
    const a = new Float64Array(3);
    const b = new Float64Array(3);
    const spin = (id: number, dt: number) => {
      rotationAngles(id, 1e8, a);
      rotationAngles(id, 1e8 + dt, b);
      return ((b[2]! - a[2]! + 540) % 360) - 180;
    };
    expect(spin(399, 86164.0905)).toBeCloseTo(0, 3);
    expect(spin(399, 3600)).toBeCloseTo(15.04, 2);
    expect(spin(299, 86400)).toBeLessThan(0);
    expect(spin(799, 3600)).toBeLessThan(0);
  });
});
