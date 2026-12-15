import { C_KM_S } from "../constants.ts";
import { eclipticFromEquatorial } from "../frames.ts";
import { bodyRadiusKm } from "../landings.ts";
import { bodyToEcliptic } from "../rotation.ts";
import { frameAt, refraction, type StateFn } from "./ground.ts";

// T-249, T-250 (VN-SCN-016, VN-SCN-025): the sky from a place on a body's surface. A local frame (east, north, up and
// the observer's heliocentric position and velocity, ecliptic J2000) turns any direction into altitude and azimuth;
// the Sun, Moon and planets are taken at their apparent places from there: light-time (the body where it was when the
// light left it, from the observer) and first-order aberration by the observer's velocity.
// - On Earth the frame is ground.ts's: IAU 1976/1980 precession and nutation, apparent sidereal time, the WGS84
//   ellipsoid with the geodetic vertical; so the altitudes are bodyAltAz's (T-248), checked against NOAA there.
// - Elsewhere the body's IAU rotation model (rotation.ts, VN-SCN-009), a sphere of the body's mean radius, and
//   planetocentric latitude and east longitude (as the landing sites are given).
// Refraction (Saemundsson, standard air) only on Earth and only when asked. Pure; azimuth from north through east.

const DEG = Math.PI / 180;
const EARTH = 399;
const WGS84_A = 6378.137;
const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);

export interface Observer {
  /** Horizons ID of the body stood on. */
  body: number;
  /** Degrees: geodetic on Earth, planetocentric elsewhere; east longitude. */
  lat: number;
  lon: number;
  /** km above the ellipsoid (Earth) or the mean sphere. */
  height?: number;
}

export interface LocalFrame {
  /** Rows east, north, up as ecliptic J2000 unit vectors (row-major 3x3). */
  enu: Float64Array;
  /** Observer's heliocentric ecliptic J2000 position, km, and velocity, km/s. */
  pos: Float64Array;
  vel: Float64Array;
  body: number;
}

export interface SkyPlace {
  /** Degrees above the horizon (refraction added when asked, Earth only). */
  alt: number;
  /** Degrees from north through east, [0, 360). */
  az: number;
  /** km from the observer. */
  distance: number;
}

const st = new Float64Array(6);
const tmp = new Float64Array(3);
const axes = new Float64Array(9);

/** ENU rows from three equatorial-of-date (Earth) or body-fixed vectors mapped by `toEcliptic`. */
function rows(
  e: number[],
  n: number[],
  u: number[],
  toEcliptic: (v: number[], out: Float64Array) => void,
): Float64Array {
  const m = new Float64Array(9);
  for (const [k, v] of [e, n, u].entries()) {
    toEcliptic(v, tmp);
    m[3 * k] = tmp[0]!;
    m[3 * k + 1] = tmp[1]!;
    m[3 * k + 2] = tmp[2]!;
  }
  return m;
}

/** The observer's local frame at TDB t, or null where the ephemeris or the rotation model has nothing. */
export function localFrame(obs: Observer, t: number, state: StateFn): LocalFrame | null {
  if (!state(obs.body, t, st)) return null;
  const centre = [st[0]!, st[1]!, st[2]!];
  const vel = Float64Array.from([st[3]!, st[4]!, st[5]!]);
  const phi = obs.lat * DEG;
  const h = obs.height ?? 0;
  let enu: Float64Array;
  let offset: number[];
  if (obs.body === EARTH) {
    const f = frameAt(t);
    const lam = obs.lon * DEG + f.gast;
    const nr = WGS84_A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const sl = Math.sin(lam);
    const cl = Math.cos(lam);
    // true equator and equinox of date to J2000 equatorial (the transpose of f.m), then to the ecliptic
    const back = (v: number[], out: Float64Array) => {
      const m = f.m;
      const j = [
        m[0]! * v[0]! + m[3]! * v[1]! + m[6]! * v[2]!,
        m[1]! * v[0]! + m[4]! * v[1]! + m[7]! * v[2]!,
        m[2]! * v[0]! + m[5]! * v[1]! + m[8]! * v[2]!,
      ];
      eclipticFromEquatorial(j, out);
    };
    enu = rows([-sl, cl, 0], [-sp * cl, -sp * sl, cp], [cp * cl, cp * sl, sp], back);
    back([(nr + h) * cp * cl, (nr + h) * cp * sl, (nr * (1 - E2) + h) * sp], tmp);
    offset = [tmp[0]!, tmp[1]!, tmp[2]!];
  } else {
    if (!bodyToEcliptic(obs.body, t, axes)) return null;
    const r = bodyRadiusKm(obs.body) + h;
    if (!(r > 0)) return null;
    const lam = obs.lon * DEG;
    const sp = Math.sin(phi);
    const cp = Math.cos(phi);
    const sl = Math.sin(lam);
    const cl = Math.cos(lam);
    const fixed = (v: number[], out: Float64Array) => {
      for (let k = 0; k < 3; k++) out[k] = axes[3 * k]! * v[0]! + axes[3 * k + 1]! * v[1]! + axes[3 * k + 2]! * v[2]!;
    };
    enu = rows([-sl, cl, 0], [-sp * cl, -sp * sl, cp], [cp * cl, cp * sl, sp], fixed);
    offset = [r * enu[6]!, r * enu[7]!, r * enu[8]!];
  }
  const pos = Float64Array.from([centre[0]! + offset[0]!, centre[1]! + offset[1]!, centre[2]! + offset[2]!]);
  return { enu, pos, vel, body: obs.body };
}

/** First-order aberration of the unit vector u (in place) by velocity v, km/s. */
export function aberrate(u: Float64Array | number[], v: ArrayLike<number>): void {
  const b0 = v[0]! / C_KM_S;
  const b1 = v[1]! / C_KM_S;
  const b2 = v[2]! / C_KM_S;
  const ub = u[0]! * b0 + u[1]! * b1 + u[2]! * b2;
  const w0 = u[0]! + b0 - ub * u[0]!;
  const w1 = u[1]! + b1 - ub * u[1]!;
  const w2 = u[2]! + b2 - ub * u[2]!;
  const l = Math.hypot(w0, w1, w2);
  u[0] = w0 / l;
  u[1] = w1 / l;
  u[2] = w2 / l;
}

/** Altitude and azimuth (degrees) of an ecliptic J2000 unit vector in the frame, into out[0], out[1]. */
export function directionAltAz(f: LocalFrame, u: ArrayLike<number>, out: Float64Array | number[]): void {
  const m = f.enu;
  const e = m[0]! * u[0]! + m[1]! * u[1]! + m[2]! * u[2]!;
  const n = m[3]! * u[0]! + m[4]! * u[1]! + m[5]! * u[2]!;
  const up = m[6]! * u[0]! + m[7]! * u[1]! + m[8]! * u[2]!;
  out[0] = Math.asin(Math.max(-1, Math.min(1, up))) / DEG;
  out[1] = (((Math.atan2(e, n) / DEG) % 360) + 360) % 360;
}

const d = new Float64Array(3);
const ad = new Float64Array(2);

/**
 * The apparent altitude, azimuth and distance of body `id` from the observer at TDB t; null for the body stood on or
 * where the ephemeris has no state. The Sun (10) is taken from `state` like any body (the caller's state function
 * gives the Sun's place).
 */
export function bodyPlace(f: LocalFrame, state: StateFn, id: number, t: number, refract = false): SkyPlace | null {
  if (id === f.body) return null;
  let tau = 0;
  for (let k = 0; k < 3; k++) {
    if (!state(id, t - tau, st)) return null;
    d[0] = st[0]! - f.pos[0]!;
    d[1] = st[1]! - f.pos[1]!;
    d[2] = st[2]! - f.pos[2]!;
    tau = Math.hypot(d[0], d[1], d[2]) / C_KM_S;
  }
  const dist = Math.hypot(d[0]!, d[1]!, d[2]!);
  d[0] = d[0]! / dist;
  d[1] = d[1]! / dist;
  d[2] = d[2]! / dist;
  aberrate(d, f.vel);
  directionAltAz(f, d, ad);
  const alt = refract && f.body === EARTH ? ad[0]! + refraction(ad[0]!) : ad[0]!;
  return { alt, az: ad[1]!, distance: dist };
}

/** A star's altitude and azimuth from its ecliptic J2000 direction (aberration applied), into out. */
export function starPlace(f: LocalFrame, u: ArrayLike<number>, out: Float64Array | number[], refract = false): void {
  d[0] = u[0]!;
  d[1] = u[1]!;
  d[2] = u[2]!;
  aberrate(d, f.vel);
  directionAltAz(f, d, out);
  if (refract && f.body === EARTH) out[0] = out[0]! + refraction(out[0]!);
}

/** Angular radius (degrees) of a sphere of radius r km at distance km. */
export const angularRadiusDeg = (r: number, distance: number): number => Math.asin(Math.min(1, r / distance)) / DEG;
