import { SECONDS_PER_DAY, calendarToJd, utcFromTdb, J2000_JD } from "../time/scales";
import { gstime, propagate, type Satrec } from "./sgp4";

// T-252 (VN-INF-022): satellite passes over a place. SGP4 from the shipped GP elements gives the satellite in TEME;
// a rotation by Greenwich mean sidereal time (IAU 1982, as SGP4's TEME is defined; UT1 taken as UTC, polar motion
// left out) puts it in the Earth-fixed frame, where the observer stands on the WGS84 ellipsoid. Altitudes are
// geometric (no refraction), so rise and set are the satellite crossing the true horizon.
// - The Sun: the Astronomical Almanac's low-precision formula (section C, 0.01 deg from 1950 to 2050), taken in the
//   equator of date as TEME; far better than the shadow and twilight tests need.
// - Sunlit: the line from the satellite to the Sun misses the Earth (a sphere of WGS84's equatorial radius, the Sun a
//   point: the umbra's edge).
// - A dark sky: the Sun more than 6 deg below the observer's horizon (civil twilight ended).
// - Magnitude: the observers' convention of a standard magnitude at 1000 km and half lit (phase 90 deg), scaled by
//   range and by a diffusely reflecting sphere's phase law. Rough by nature: a satellite's brightness depends on its
//   attitude and its panels.
// Times are TDB seconds since J2000 like everything in core. Pure; nothing about the place leaves the function.

const DEG = Math.PI / 180;
const WGS84_A = 6378.137;
const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);
const AU_KM = 149597870.7;

/** Geodetic latitude and east longitude in degrees, height above the ellipsoid in km. */
export interface Site {
  lat: number;
  lon: number;
  height?: number;
}

export interface PassSatellite {
  norad: number;
  name: string;
  /** Element epoch, TDB seconds since J2000. */
  epoch: number;
  sat: Satrec;
  /** Magnitude at 1000 km, half lit; null where none is known (then no magnitude is given). */
  stdMag: number | null;
}

export interface LookPoint {
  /** TDB seconds since J2000. */
  t: number;
  /** Azimuth from north through east, degrees in [0, 360). */
  az: number;
  /** Altitude above the horizon, degrees. */
  alt: number;
}

export interface Pass {
  norad: number;
  name: string;
  rise: LookPoint;
  max: LookPoint;
  set: LookPoint;
  /** km at the highest point. */
  range: number;
  /** Sunlit at the highest point. */
  sunlit: boolean;
  /** The Sun's altitude at the place at the highest point, degrees. */
  sunAlt: number;
  /** Part of the pass where the satellite is sunlit and the sky dark; null when there is none. */
  visible: { from: LookPoint; to: LookPoint } | null;
  /** Brightest magnitude while visible; null when not visible or the satellite has no standard magnitude. */
  mag: number | null;
}

/**
 * Rough standard magnitudes (1000 km, half lit), as visual observers' lists give them (McCants' qs.mag convention,
 * as Heavens-Above uses).
 */
export const STD_MAG: Readonly<Record<number, number>> = {
  25544: -1.8, // ISS
  48274: -0.8, // Tiangong
  20580: 2.2, // Hubble
};

/** NORAD numbers of the satellites passes are given for (VN-INF-022). */
export const PASS_NORADS = [25544, 48274, 20580] as const;

/** Twilight threshold: the sky counts as dark with the Sun this far below the horizon (degrees). */
export const DARK_SUN_ALT = -6;

/** Earth-fixed (ITRS-like) position of a site, km. */
export function siteEcef(s: Site): [number, number, number] {
  const phi = s.lat * DEG;
  const lam = s.lon * DEG;
  const h = s.height ?? 0;
  const sp = Math.sin(phi);
  const n = WGS84_A / Math.sqrt(1 - E2 * sp * sp);
  return [(n + h) * Math.cos(phi) * Math.cos(lam), (n + h) * Math.cos(phi) * Math.sin(lam), (n * (1 - E2) + h) * sp];
}

/** Unit vector to the Sun, equator and equinox of date, and its distance in km; AA low-precision formula. */
export function sunDirection(jdUt: number): { u: [number, number, number]; distance: number } {
  const n = jdUt - J2000_JD;
  const L = (280.46 + 0.9856474 * n) * DEG;
  const g = (357.528 + 0.9856003 * n) * DEG;
  const lambda = L + (1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const eps = (23.439 - 4e-7 * n) * DEG;
  const R = 1.00014 - 0.01671 * Math.cos(g) - 0.00014 * Math.cos(2 * g);
  const cl = Math.cos(lambda);
  const sl = Math.sin(lambda);
  return { u: [cl, Math.cos(eps) * sl, Math.sin(eps) * sl], distance: R * AU_KM };
}

/** Lambert-sphere phase function, 1 at full phase, 1/pi at half. */
const phaseFn = (beta: number): number => (Math.sin(beta) + (Math.PI - beta) * Math.cos(beta)) / Math.PI;

/** Magnitude at `rangeKm` and phase angle `phaseDeg` (Sun-satellite-observer) of a standard magnitude. */
export function magnitude(stdMag: number, rangeKm: number, phaseDeg: number): number {
  const f = phaseFn(phaseDeg * DEG);
  return stdMag + 5 * Math.log10(rangeKm / 1000) - 2.5 * Math.log10(Math.max(f, 1e-6) * Math.PI);
}

/** True when the satellite at TEME position p (km) sees the Sun along unit vector s past the spherical Earth. */
export function isSunlit(p: ArrayLike<number>, s: ArrayLike<number>): boolean {
  const ps = p[0]! * s[0]! + p[1]! * s[1]! + p[2]! * s[2]!;
  if (ps >= 0) return true; // on the day side of the terminator plane
  const d2 = p[0]! * p[0]! + p[1]! * p[1]! + p[2]! * p[2]! - ps * ps;
  return d2 > WGS84_A * WGS84_A;
}

interface Sample {
  az: number;
  alt: number;
  range: number;
  /** TEME position, km */
  x: number;
  y: number;
  z: number;
  /** Observer's TEME position, km */
  ox: number;
  oy: number;
  oz: number;
  jd: number;
}

/** Look angles from a site through SGP4; null where SGP4 fails (decay). */
export class PassFinder {
  private readonly st = new Float64Array(6);
  private readonly site: [number, number, number];
  private readonly sinLat: number;
  private readonly cosLat: number;
  private readonly sinLon: number;
  private readonly cosLon: number;
  /** TDB minus UTC, seconds, for the window (leap seconds do not change within days of the elements). */
  private readonly offset: number;

  constructor(
    readonly sat: PassSatellite,
    readonly place: Site,
    near: number,
  ) {
    this.site = siteEcef(place);
    this.sinLat = Math.sin(place.lat * DEG);
    this.cosLat = Math.cos(place.lat * DEG);
    this.sinLon = Math.sin(place.lon * DEG);
    this.cosLon = Math.cos(place.lon * DEG);
    const u = utcFromTdb(near);
    const jd = calendarToJd(u.year, u.month, u.day, u.seconds);
    this.offset = near - (jd - J2000_JD) * SECONDS_PER_DAY;
  }

  jdUt(t: number): number {
    return J2000_JD + (t - this.offset) / SECONDS_PER_DAY;
  }

  look(t: number): Sample | null {
    if (propagate(this.sat.sat, (t - this.sat.epoch) / 60, this.st, 0) !== 0) return null;
    const jd = this.jdUt(t);
    const th = gstime(jd);
    const c = Math.cos(th);
    const s = Math.sin(th);
    const [x, y, z] = [this.st[0]!, this.st[1]!, this.st[2]!];
    // TEME to Earth-fixed: rotate by -theta about z
    const ex = c * x + s * y;
    const ey = -s * x + c * y;
    const dx = ex - this.site[0];
    const dy = ey - this.site[1];
    const dz = z - this.site[2];
    // east, north, up
    const e = -this.sinLon * dx + this.cosLon * dy;
    const nn = -this.sinLat * this.cosLon * dx - this.sinLat * this.sinLon * dy + this.cosLat * dz;
    const u = this.cosLat * this.cosLon * dx + this.cosLat * this.sinLon * dy + this.sinLat * dz;
    const range = Math.hypot(e, nn, u);
    const az = (((Math.atan2(e, nn) / DEG) % 360) + 360) % 360;
    const alt = Math.asin(u / range) / DEG;
    // the observer in TEME: rotate the site by +theta
    const ox = c * this.site[0] - s * this.site[1];
    const oy = s * this.site[0] + c * this.site[1];
    return { az, alt, range, x, y, z, ox, oy, oz: this.site[2], jd };
  }

  alt(t: number): number {
    return this.look(t)?.alt ?? -90;
  }

  /** The Sun's altitude at the place, degrees (geocentric direction; parallax is 9"). */
  sunAlt(smp: Sample): number {
    const { u } = sunDirection(smp.jd);
    // the ellipsoid normal in TEME
    const th = gstime(smp.jd);
    const lam = this.place.lon * DEG + th;
    const nx = this.cosLat * Math.cos(lam);
    const ny = this.cosLat * Math.sin(lam);
    const nz = this.sinLat;
    return Math.asin(u[0] * nx + u[1] * ny + u[2] * nz) / DEG;
  }

  sunlit(smp: Sample): boolean {
    return isSunlit([smp.x, smp.y, smp.z], sunDirection(smp.jd).u);
  }

  /** Visible: above the horizon, sunlit, sky dark. */
  visible(smp: Sample): boolean {
    return smp.alt > 0 && this.sunAlt(smp) < DARK_SUN_ALT && this.sunlit(smp);
  }

  mag(smp: Sample): number | null {
    if (this.sat.stdMag === null) return null;
    const { u, distance } = sunDirection(smp.jd);
    // phase angle at the satellite between the Sun and the observer
    const tos = [u[0] * distance - smp.x, u[1] * distance - smp.y, u[2] * distance - smp.z];
    const too = [smp.ox - smp.x, smp.oy - smp.y, smp.oz - smp.z];
    const cosb =
      (tos[0]! * too[0]! + tos[1]! * too[1]! + tos[2]! * too[2]!) /
      (Math.hypot(tos[0]!, tos[1]!, tos[2]!) * Math.hypot(too[0]!, too[1]!, too[2]!));
    return magnitude(this.sat.stdMag, smp.range, Math.acos(Math.max(-1, Math.min(1, cosb))) / DEG);
  }
}

const point = (t: number, s: Sample): LookPoint => ({ t, az: s.az, alt: s.alt });

/** Time in [a, b] where f changes sign (f(a) <= 0 < f(b) or the reverse), to `tol` seconds. */
function bisect(f: (t: number) => number, a: number, b: number, tol: number): number {
  const up = f(a) <= 0;
  while (b - a > tol) {
    const m = (a + b) / 2;
    if (f(m) <= 0 === up) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Maximum of a unimodal f on [a, b] (golden section), to `tol` seconds. */
function peak(f: (t: number) => number, a: number, b: number, tol: number): number {
  const r = (Math.sqrt(5) - 1) / 2;
  let c = b - r * (b - a);
  let d = a + r * (b - a);
  let fc = f(c);
  let fd = f(d);
  while (b - a > tol) {
    if (fc > fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - r * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + r * (b - a);
      fd = f(d);
    }
  }
  return (a + b) / 2;
}

export interface PassOptions {
  /** Coarse step, seconds (default 20). */
  step?: number;
}

/**
 * The passes of `sat` over `place` that rise and set within [from, to] (TDB seconds), in time order. A pass already
 * up at `from` or still up at `to` is left out.
 */
export function findPasses(sat: PassSatellite, place: Site, from: number, to: number, opt: PassOptions = {}): Pass[] {
  const step = opt.step ?? 20;
  const f = new PassFinder(sat, place, from);
  const alt = (t: number): number => f.alt(t);
  const out: Pass[] = [];
  let t0 = from;
  let a0 = alt(t0);
  let a1: number;
  let rise: number | null = null;
  for (let t1 = from + step; t1 <= to; t1 += step) {
    a1 = alt(t1);
    if (a0 <= 0 && a1 > 0) rise = bisect(alt, t0, t1, 0.5);
    else if (a0 > 0 && a1 <= 0 && rise !== null) {
      out.push(build(f, sat, rise, bisect(alt, t0, t1, 0.5)));
      rise = null;
    } else if (a0 <= 0 && a1 <= 0 && a0 > -3) {
      // a grazing pass shorter than a step: the samples straddle a peak just below or above the horizon
      const a2 = alt(t1 + step);
      if (a1 > a0 && a1 >= a2) {
        const tm = peak(alt, t0, t1 + step, 0.5);
        if (alt(tm) > 0 && tm + step <= to) {
          const r = bisect(alt, t0, tm, 0.5);
          const s = bisect(alt, tm, t1 + step, 0.5);
          out.push(build(f, sat, r, s));
        }
      }
    }
    t0 = t1;
    a0 = a1;
  }
  return out;
}

function build(f: PassFinder, sat: PassSatellite, tr: number, ts: number): Pass {
  const tm = peak((t) => f.alt(t), tr, ts, 0.5);
  const sr = f.look(tr)!;
  const sm = f.look(tm)!;
  const ss = f.look(ts)!;
  // the visible stretch and the brightest magnitude in it, sampled every 10 s
  let from: LookPoint | null = null;
  let to: LookPoint | null = null;
  let mag: number | null = null;
  const n = Math.max(2, Math.ceil((ts - tr) / 10));
  for (let i = 0; i <= n; i++) {
    const t = tr + ((ts - tr) * i) / n;
    const s = f.look(t);
    if (!s || !f.visible(s)) continue;
    if (!from) from = point(t, s);
    to = point(t, s);
    const m = f.mag(s);
    if (m !== null && (mag === null || m < mag)) mag = m;
  }
  return {
    norad: sat.norad,
    name: sat.name,
    rise: point(tr, sr),
    max: point(tm, sm),
    set: point(ts, ss),
    range: sm.range,
    sunlit: f.sunlit(sm),
    sunAlt: f.sunAlt(sm),
    visible: from && to ? { from, to } : null,
    mag,
  };
}

/** All passes of `sats` over `place` in [from, to], in time order. */
export function nextPasses(sats: readonly PassSatellite[], place: Site, from: number, to: number): Pass[] {
  return sats.flatMap((s) => findPasses(s, place, from, to)).sort((a, b) => a.rise.t - b.rise.t);
}
