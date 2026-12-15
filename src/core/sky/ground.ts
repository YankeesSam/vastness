import { C_KM_S } from "../constants";
import { equatorialFromEcliptic } from "../frames";
import { precessionNutation } from "../sgp4/teme";
import { SECONDS_PER_DAY, calendarToJd, ttFromTdb, utcFromTdb } from "../time/scales";

// T-248 (VN-SCN-016): the ground view's core. The altitude and azimuth of the Sun, Moon, planets and stars for a
// place on Earth at a time, at their apparent places:
// - light-time: the body where it was when the light left it (two iterations, from the topocentric distance);
// - annual aberration, from Earth's heliocentric velocity (first order; the Sun's barycentric motion adds < 0.1");
// - IAU 1976 precession and IAU 1980 nutation (src/core/sgp4/teme.ts) to the true equator and equinox of date;
// - Greenwich apparent sidereal time: IAU 1982 GMST plus the equation of the equinoxes; UT1 taken as UTC (< 0.9 s,
//   0.004 deg);
// - the observer on the WGS84 ellipsoid: topocentric parallax (the Moon's is up to a degree); the horizon is
//   normal to the ellipsoid (geodetic latitude).
// Refraction is left out unless asked for (Saemundsson's formula, standard air). Azimuth is from north through east.
// Pure.

const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
const WGS84_A = 6378.137;
const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);
const EARTH = 399;

/** Geodetic latitude and east longitude in degrees, height above the ellipsoid in km (default 0). */
export interface Place {
  lat: number;
  lon: number;
  height?: number;
}

export interface Horizontal {
  /** Altitude above the horizon, degrees. */
  alt: number;
  /** Azimuth from north through east, degrees in [0, 360). */
  az: number;
}

export interface Apparent {
  /** Right ascension and declination of the true equator and equinox of date, radians. */
  ra: number;
  dec: number;
  /** km */
  distance: number;
}

/** Heliocentric ecliptic J2000 state (km, km/s) of `id` at TDB t into out[0..5]; false where there is none. */
export type StateFn = (id: number, t: number, out: Float64Array) => boolean;

const wrap = (a: number): number => ((a % TWO_PI) + TWO_PI) % TWO_PI;

/** IAU 1982 Greenwich mean sidereal time, radians in [0, 2 pi), at the Julian date `jdUt1` (UT1). */
export function gmst(jdUt1: number): number {
  // split the day so the large multiple of the day count keeps its precision
  const jd0 = Math.floor(jdUt1 - 0.5) + 0.5;
  const secs = (jdUt1 - jd0) * SECONDS_PER_DAY;
  const T0 = (jd0 - 2451545) / 36525;
  const T = (jdUt1 - 2451545) / 36525;
  const s = 24110.54841 + 8640184.812866 * T0 + 1.002737909350795 * secs + 0.093104 * T * T - 6.2e-6 * T * T * T;
  return wrap((s / SECONDS_PER_DAY) * TWO_PI);
}

/** Altitude and azimuth (degrees) of a direction at right ascension and declination (rad, of date) for a place. */
export function equatorialToHorizontal(ra: number, dec: number, gast: number, place: Place): Horizontal {
  const phi = place.lat * DEG;
  const h = gast + place.lon * DEG - ra;
  const sinAlt = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const az = Math.atan2(
    -Math.cos(dec) * Math.sin(h),
    Math.sin(dec) * Math.cos(phi) - Math.cos(dec) * Math.sin(phi) * Math.cos(h),
  );
  return { alt: alt / DEG, az: wrap(az) / DEG };
}

/** Refraction (degrees) to add to a true altitude (degrees): Saemundsson 1986, 10 C and 1010 hPa; 0 below -1 deg. */
export function refraction(altDeg: number): number {
  if (altDeg < -1) return 0;
  const r = 1.02 / Math.tan((altDeg + 10.3 / (altDeg + 5.11)) * DEG); // arcminutes
  return Math.max(0, r) / 60;
}

export interface Frame {
  /** J2000 equatorial to true equator of date, row-major. */
  m: number[];
  /** Greenwich apparent sidereal time, rad. */
  gast: number;
}

export function frameAt(t: number): Frame {
  const ttt = ttFromTdb(t) / (SECONDS_PER_DAY * 36525);
  const { P, N, eqe } = precessionNutation(ttt);
  const m = new Array<number>(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      m[3 * i + j] = N[3 * i]! * P[j]! + N[3 * i + 1]! * P[3 + j]! + N[3 * i + 2]! * P[6 + j]!;
  const u = utcFromTdb(t);
  return { m, gast: wrap(gmst(calendarToJd(u.year, u.month, u.day, u.seconds)) + eqe) };
}

const apply = (m: number[], v: ArrayLike<number>): [number, number, number] => [
  m[0]! * v[0]! + m[1]! * v[1]! + m[2]! * v[2]!,
  m[3]! * v[0]! + m[4]! * v[1]! + m[5]! * v[2]!,
  m[6]! * v[0]! + m[7]! * v[1]! + m[8]! * v[2]!,
];

/** The observer's offset from Earth's centre in the true equator of date, km. */
function station(place: Place, gast: number): [number, number, number] {
  const phi = place.lat * DEG;
  const lam = place.lon * DEG + gast;
  const n = WGS84_A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const h = place.height ?? 0;
  return [
    (n + h) * Math.cos(phi) * Math.cos(lam),
    (n + h) * Math.cos(phi) * Math.sin(lam),
    (n * (1 - E2) + h) * Math.sin(phi),
  ];
}

/** First-order annual aberration of the unit vector u by the observer's velocity v (km/s), same frame. */
function aberrate(u: [number, number, number], v: ArrayLike<number>): [number, number, number] {
  const b = [v[0]! / C_KM_S, v[1]! / C_KM_S, v[2]! / C_KM_S];
  const ub = u[0] * b[0]! + u[1] * b[1]! + u[2] * b[2]!;
  const w: [number, number, number] = [u[0] + b[0]! - ub * u[0], u[1] + b[1]! - ub * u[1], u[2] + b[2]! - ub * u[2]];
  const l = Math.hypot(...w);
  return [w[0] / l, w[1] / l, w[2] / l];
}

const earth = new Float64Array(6);
const body = new Float64Array(6);
const eq = new Float64Array(3);

/**
 * The apparent direction and distance of `id` from `offset` (km from Earth's centre, ecliptic J2000; zero for the
 * geocentre) at TDB t, in J2000 equatorial; null where the ephemeris has no state.
 */
function apparentJ2000(state: StateFn, id: number, t: number, offset: ArrayLike<number> | null) {
  if (!state(EARTH, t, earth)) return null;
  const ox = earth[0]! + (offset ? offset[0]! : 0);
  const oy = earth[1]! + (offset ? offset[1]! : 0);
  const oz = earth[2]! + (offset ? offset[2]! : 0);
  let tau = 0;
  let d = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    if (!state(id, t - tau, body)) return null;
    d = [body[0]! - ox, body[1]! - oy, body[2]! - oz];
    tau = Math.hypot(d[0]!, d[1]!, d[2]!) / C_KM_S;
  }
  const dist = Math.hypot(d[0]!, d[1]!, d[2]!);
  equatorialFromEcliptic(d, eq);
  const u: [number, number, number] = [eq[0]! / dist, eq[1]! / dist, eq[2]! / dist];
  const vel = equatorialFromEcliptic([earth[3]!, earth[4]!, earth[5]!], new Float64Array(3));
  return { u: aberrate(u, vel), dist };
}

const toRaDec = (v: [number, number, number]) => ({
  ra: wrap(Math.atan2(v[1], v[0])),
  dec: Math.asin(Math.max(-1, Math.min(1, v[2] / Math.hypot(...v)))),
});

/** Geocentric apparent right ascension, declination (true equator and equinox of date) and distance of `id`. */
export function apparentGeocentric(state: StateFn, id: number, t: number): Apparent | null {
  const a = apparentJ2000(state, id, t, null);
  if (!a) return null;
  return { ...toRaDec(apply(frameAt(t).m, a.u)), distance: a.dist };
}

/**
 * Topocentric altitude and azimuth (degrees) of the Sun (10), the Moon or a planet seen from `place` at TDB t, its
 * topocentric apparent RA and declination of date (rad) and distance (km); refraction added when `refract`.
 */
export function bodyAltAz(
  state: StateFn,
  id: number,
  place: Place,
  t: number,
  refract = false,
): (Horizontal & Apparent) | null {
  if (id === EARTH) return null;
  const f = frameAt(t);
  const a = apparentJ2000(state, id, t, null);
  if (!a) return null;
  // geocentric apparent vector of date, then the observer's offset taken away
  const g = apply(f.m, a.u);
  const s = station(place, f.gast);
  const v: [number, number, number] = [g[0] * a.dist - s[0], g[1] * a.dist - s[1], g[2] * a.dist - s[2]];
  const rd = toRaDec(v);
  const h = equatorialToHorizontal(rd.ra, rd.dec, f.gast, place);
  return { ...h, alt: refract ? h.alt + refraction(h.alt) : h.alt, ...rd, distance: Math.hypot(...v) };
}

/**
 * A star from its J2000 (ICRS) right ascension and declination (degrees, epoch J2000, proper motion not applied):
 * annual aberration (Earth's velocity from `state` when given), precession and nutation, then altitude and azimuth.
 */
export function starAltAz(
  raDeg: number,
  decDeg: number,
  place: Place,
  t: number,
  state?: StateFn,
  refract = false,
): Horizontal & { ra: number; dec: number } {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  let u: [number, number, number] = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  if (state?.(EARTH, t, earth))
    u = aberrate(u, equatorialFromEcliptic([earth[3]!, earth[4]!, earth[5]!], new Float64Array(3)));
  const f = frameAt(t);
  const rd = toRaDec(apply(f.m, u));
  const h = equatorialToHorizontal(rd.ra, rd.dec, f.gast, place);
  return { ...h, alt: refract ? h.alt + refraction(h.alt) : h.alt, ...rd };
}
