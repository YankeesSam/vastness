import { AU_KM } from "./constants.ts";

// T-269 (VN-SCN-021): meteor showers. Each shower's debris stream is drawn along its parent's orbit where that orbit
// passes Earth's, with the shower's peak and radiant from the IMO working list. Pure, no allocation per call where an
// out array is given.
//
// Parents: heliocentric ecliptic J2000 osculating elements from the JPL Small-Body Database API (full precision,
// retrieved 2026-12-20): 109P/Swift-Tuttle (epoch JD 2450000.5), 3200 Phaethon (JD 2461200.5), 1P/Halley
// (JD 2439875.5). Only the shape and orientation of the orbit are used: a stream lies along the orbit, not at the
// parent's place on it.
//
// Earth: E. M. Standish, "Keplerian Elements for Approximate Positions of the Major Planets" (JPL SSD), Table 1
// (1800-2050), the Earth-Moon barycentre: good to about 20 arcseconds over the span, a few minutes of time along the
// orbit. Solar longitude is the geocentric ecliptic longitude of the Sun, J2000 equinox, as IMO gives it.
//
// The meeting point is where the parent's orbit comes closest to Earth's (a local minimum of the distance from a point
// on the parent orbit to Earth's orbit, on the branch named: before or after the parent's perihelion); the date
// Earth reaches it is when Earth's solar longitude equals that of the point on Earth's orbit nearest to it.

const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
const DAY = 86_400;
const JULIAN_CENTURY_S = 36_525 * DAY;
const YEAR_S = 365.25 * DAY;
const KEPLER_ITERATIONS = 30;

/** Orbit shape and orientation: a (AU), e, and i, node, argument of perihelion (deg), heliocentric ecliptic J2000. */
export interface ParentOrbit {
  readonly name: string;
  readonly aAu: number;
  readonly e: number;
  readonly iDeg: number;
  readonly nodeDeg: number;
  readonly periDeg: number;
  /** Osculating epoch, JD TDB (SBDB). */
  readonly epochJd: number;
}

/** JPL SBDB, retrieved 2026-12-20. */
export const SWIFT_TUTTLE: ParentOrbit = {
  name: "109P/Swift-Tuttle",
  aAu: 26.0920694978266,
  e: 0.963225755046038,
  iDeg: 113.453816997171,
  nodeDeg: 139.3811920815948,
  periDeg: 152.9821676305871,
  epochJd: 2450000.5,
};
export const PHAETHON: ParentOrbit = {
  name: "3200 Phaethon",
  aAu: 1.27146462052242,
  e: 0.8896722828603191,
  iDeg: 22.31052711986321,
  nodeDeg: 265.0988062135497,
  periDeg: 322.3001681114412,
  epochJd: 2461200.5,
};
export const HALLEY: ParentOrbit = {
  name: "1P/Halley",
  aAu: 17.92863504856923,
  e: 0.9679359956953211,
  iDeg: 162.1905300439129,
  nodeDeg: 59.09894720612437,
  periDeg: 112.2414314637764,
  epochJd: 2439875.5,
};

export interface Shower {
  /** IMO three-letter code. */
  readonly code: string;
  readonly name: string;
  readonly parent: ParentOrbit;
  /** Catalog ID of the parent where the app carries it (Halley), else null. */
  readonly parentId: number | null;
  /** The parent's orbit meets Earth's after perihelion (1, true anomaly 0..pi) or before it (-1). */
  readonly branch: 1 | -1;
  /** IMO 2026 maximum, UTC ISO (the hour where IMO gives one, else noon of the day). */
  readonly peakUtc: string;
  /** IMO maximum, solar longitude (deg, J2000). */
  readonly peakLonDeg: number;
  /** IMO activity period. */
  readonly active: string;
  /** IMO radiant at maximum, RA and Dec (deg, J2000). */
  readonly radiantRaDeg: number;
  readonly radiantDecDeg: number;
  /** Atmospheric entry speed, km/s. */
  readonly vKmS: number;
  readonly zhr: number;
}

/**
 * IMO Meteor Shower Calendar 2026 (J. Rendtel, IMO INFO(3-25)), Table 5 "Working List of Visual Meteor Showers" and
 * the shower texts: Perseids maximum August 13, 02h to 04h UT; Geminids December 14, 14h UT; eta-Aquariids May 6 and
 * Orionids October 21, no hour given.
 */
export const SHOWERS: readonly Shower[] = [
  {
    code: "ETA",
    name: "η-Aquariids",
    parent: HALLEY,
    parentId: 1000036,
    branch: 1,
    peakUtc: "2026-05-06T12:00:00Z",
    peakLonDeg: 45.5,
    active: "Apr 19 – May 28",
    radiantRaDeg: 338,
    radiantDecDeg: -1,
    vKmS: 66,
    zhr: 50,
  },
  {
    code: "PER",
    name: "Perseids",
    parent: SWIFT_TUTTLE,
    parentId: null,
    branch: 1,
    peakUtc: "2026-08-13T03:00:00Z",
    peakLonDeg: 140.0,
    active: "Jul 17 – Aug 24",
    radiantRaDeg: 48,
    radiantDecDeg: 58,
    vKmS: 59,
    zhr: 100,
  },
  {
    code: "ORI",
    name: "Orionids",
    parent: HALLEY,
    parentId: 1000036,
    branch: -1,
    peakUtc: "2026-10-21T12:00:00Z",
    peakLonDeg: 208,
    active: "Oct 2 – Nov 7",
    radiantRaDeg: 95,
    radiantDecDeg: 16,
    vKmS: 66,
    zhr: 20,
  },
  {
    code: "GEM",
    name: "Geminids",
    parent: PHAETHON,
    parentId: null,
    branch: -1,
    peakUtc: "2026-12-14T14:00:00Z",
    peakLonDeg: 262.2,
    active: "Dec 4 – Dec 20",
    radiantRaDeg: 112,
    radiantDecDeg: 33,
    vKmS: 35,
    zhr: 150,
  },
];

/** Heliocentric ecliptic J2000 position (km) at true anomaly nu (rad) on an orbit, into out[o..o+2]. */
export function orbitPosition(p: ParentOrbit, nu: number, out: Float64Array, o = 0): Float64Array {
  return conicPosition(p.aAu * (1 - p.e * p.e), p.e, p.iDeg * DEG, p.nodeDeg * DEG, p.periDeg * DEG, nu, out, o);
}

function conicPosition(
  pAu: number,
  e: number,
  i: number,
  node: number,
  peri: number,
  nu: number,
  out: Float64Array,
  o: number,
): Float64Array {
  const r = (pAu * AU_KM) / (1 + e * Math.cos(nu));
  const u = peri + nu;
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const cn = Math.cos(node);
  const sn = Math.sin(node);
  const ci = Math.cos(i);
  out[o] = r * (cn * cu - sn * su * ci);
  out[o + 1] = r * (sn * cu + cn * su * ci);
  out[o + 2] = r * su * Math.sin(i);
  return out;
}

/** Standish Table 1 Earth-Moon barycentre elements at TDB seconds since J2000: a, e, i, node, peri (rad), M (rad). */
function earthElements(tdb: number): [number, number, number, number, number, number] {
  const T = tdb / JULIAN_CENTURY_S;
  const a = 1.00000261 + 0.00000562 * T;
  const e = 0.01671123 - 0.00004392 * T;
  const i = (-0.00001531 - 0.01294668 * T) * DEG;
  const L = (100.46457166 + 35999.37244981 * T) * DEG;
  const varpi = (102.93768193 + 0.32327364 * T) * DEG;
  const node = 0;
  return [a, e, i, node, varpi - node, L - varpi];
}

function trueAnomaly(M: number, e: number): number {
  const m = ((M % TWO_PI) + TWO_PI) % TWO_PI;
  let E = m;
  for (let k = 0; k < KEPLER_ITERATIONS; k++) {
    const d = (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
    E -= d;
    if (Math.abs(d) < 1e-15) break;
  }
  return 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
}

/** Earth's heliocentric ecliptic J2000 position (km) at TDB seconds since J2000 (Standish mean elements). */
export function earthPosition(tdb: number, out: Float64Array = new Float64Array(3), o = 0): Float64Array {
  const [a, e, i, node, peri, M] = earthElements(tdb);
  return conicPosition(a * (1 - e * e), e, i, node, peri, trueAnomaly(M, e), out, o);
}

/** The Sun's geocentric ecliptic longitude (deg, 0..360, J2000 equinox) at TDB seconds since J2000. */
export function solarLongitude(tdb: number): number {
  const p = earthPosition(tdb, scratch);
  return wrap360(Math.atan2(-p[1]!, -p[0]!) / DEG);
}

const scratch = new Float64Array(3);

function wrap360(d: number): number {
  return ((d % 360) + 360) % 360;
}

function wrap180(d: number): number {
  return wrap360(d + 180) - 180;
}

/** The TDB time nearest `near` (within half a year) at which the solar longitude is lonDeg. */
export function timeAtSolarLongitude(lonDeg: number, near: number): number {
  // Earth moves about 0.9856 deg a day; Newton steps on the measured rate converge in a few.
  let t = near + (wrap180(lonDeg - solarLongitude(near)) / 360) * YEAR_S;
  for (let k = 0; k < 20; k++) {
    const d = wrap180(lonDeg - solarLongitude(t));
    if (Math.abs(d) < 1e-9) break;
    const rate = wrap180(solarLongitude(t + DAY) - solarLongitude(t - DAY)) / (2 * DAY);
    t += d / rate;
  }
  return t;
}

export interface StreamMeet {
  /** True anomaly (rad) on the parent's orbit of the point nearest Earth's orbit. */
  nu: number;
  /** That point, heliocentric ecliptic J2000 km. */
  point: Float64Array;
  /** Distance from it to Earth's orbit, km. */
  distanceKm: number;
  /** Solar longitude (deg) when Earth is at the point of its orbit nearest the stream. */
  lonDeg: number;
}

/** Half-width (rad) of the search for Earth's nearest point about a point's own longitude. */
const EARTH_BRACKET = 0.2;

/**
 * True anomaly of the point of Earth's orbit at p's ecliptic longitude. That orbit is nearly a circle in the ecliptic
 * (e 0.017), so for a p anywhere near it this is almost its nearest point.
 */
function earthNuBeside(p: Float64Array, el: ReturnType<typeof earthElements>): number {
  return Math.atan2(p[1]!, p[0]!) - el[3] - el[4];
}

/** Distance (km) from p to the point of Earth's orbit at true anomaly nu, which goes into q. */
function toEarthPoint(p: Float64Array, el: ReturnType<typeof earthElements>, nu: number, q: Float64Array): number {
  const [a, e, i, node, peri] = el;
  conicPosition(a * (1 - e * e), e, i, node, peri, nu, q, 0);
  return Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!, q[2]! - p[2]!);
}

/** Distance (km) from p, a point near Earth's orbit, to that orbit, and Earth's true anomaly there. */
function toEarthOrbit(p: Float64Array, el: ReturnType<typeof earthElements>, q: Float64Array): [number, number] {
  const near = earthNuBeside(p, el);
  const [nu, d] = goldenMin((x) => toEarthPoint(p, el, x, q), near - EARTH_BRACKET, near + EARTH_BRACKET);
  return [d, nu];
}

function goldenMin(f: (x: number) => number, lo: number, hi: number): [number, number] {
  const g = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let k = 0; k < 80 && b - a > 1e-12; k++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  const x = (a + b) / 2;
  return [x, f(x)];
}

/** Parent true anomalies scanned for the meeting point, per branch. */
const PARENT_SAMPLES = 1024;

/**
 * VN-SCN-021: where the shower's parent orbit passes closest to Earth's (Earth's orbit from its elements at `tdb`),
 * on the shower's branch.
 */
export function streamMeet(s: Shower, tdb: number): StreamMeet {
  const el = earthElements(tdb);
  const p = new Float64Array(3);
  const q = new Float64Array(3);
  const dist = (nu: number): number => toEarthOrbit(orbitPosition(s.parent, nu, p), el, q)[0];
  // Scan the branch for the smallest distance; a branch (0..pi or -pi..0) crosses Earth's distance once. The scan
  // measures to the point of Earth's orbit beside each sample, one evaluation each: this runs before the first frame
  // (VN-PRF-004, D-055). The refinement then finds the nearest point itself, over a few steps either side.
  const step = Math.PI / PARENT_SAMPLES;
  let best = 0;
  let bestD = Infinity;
  for (let k = 1; k < PARENT_SAMPLES; k++) {
    const nu = s.branch * k * step;
    orbitPosition(s.parent, nu, p);
    const d = toEarthPoint(p, el, earthNuBeside(p, el), q);
    if (d < bestD) {
      bestD = d;
      best = nu;
    }
  }
  const [nu, d] = goldenMin(dist, best - 3 * step, best + 3 * step);
  const point = orbitPosition(s.parent, nu, new Float64Array(3));
  const [, earthNu] = toEarthOrbit(point, el, q);
  const [a, e, i, node, peri] = el;
  conicPosition(a * (1 - e * e), e, i, node, peri, earthNu, q, 0);
  return { nu, point, distanceKm: d, lonDeg: wrap360(Math.atan2(-q[1]!, -q[0]!) / DEG) };
}

/** The time Earth reaches the stream, nearest `near` (TDB s). */
export function meetTime(s: Shower, near: number): number {
  return timeAtSolarLongitude(streamMeet(s, near).lonDeg, near);
}

/**
 * Samples (n, 3 each, km) of the parent orbit centred on the meeting point, spanning `halfKm` of path either side,
 * into out; returns out. n odd puts the middle sample on the meeting point.
 */
export function streamArc(s: Shower, meet: StreamMeet, halfKm: number, n: number, out: Float64Array): Float64Array {
  // The path's length per radian of true anomaly at the meeting point: sqrt(r^2 + (dr/dnu)^2).
  const pAu = s.parent.aAu * (1 - s.parent.e * s.parent.e);
  const den = 1 + s.parent.e * Math.cos(meet.nu);
  const r = (pAu * AU_KM) / den;
  const drdnu = (r * s.parent.e * Math.sin(meet.nu)) / den;
  const dnu = halfKm / Math.hypot(r, drdnu);
  for (let k = 0; k < n; k++) {
    const nu = meet.nu + dnu * (n === 1 ? 0 : (2 * k) / (n - 1) - 1);
    orbitPosition(s.parent, nu, out, 3 * k);
  }
  return out;
}
