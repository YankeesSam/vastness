// T-180 (VN-EXT-032): visual-binary orbits, for drawing a pair's components where their separation shows. The
// elements are those of the Sixth Catalog of Orbits of Visual Binary Stars (WDS ORB6, Hartkopf, Mason and Worley,
// USNO; now at Georgia State University): the Campbell elements of the secondary's orbit about the primary on the
// sky. From them the position angle (theta, from north through east) and separation (rho) at a date, the way the
// catalogue's own ephemeris computes them (Thiele-Innes constants, Kepler's equation). Pure: no I/O.

/** Campbell elements, in the units used here (the ORB6 parser in tools/neighbours/orb6.ts converts to them). */
export interface VisualOrbit {
  /** Period, Besselian years. */
  readonly periodYr: number;
  /** Semi-major axis, arcseconds. */
  readonly aArcsec: number;
  readonly iDeg: number;
  /** Position angle of the node, degrees (equinox 2000 where the catalogue gives one). */
  readonly nodeDeg: number;
  /** Time of periastron, Besselian year. */
  readonly tPeriYr: number;
  readonly e: number;
  /** Argument of periastron, degrees, from the node. */
  readonly omegaDeg: number;
}

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

/** Days in a Besselian (tropical) year, and the Julian date of B1900.0 (Lieske 1979). */
export const BESSELIAN_YEAR_DAYS = 365.242_198_781;
export const JD_B1900 = 2_415_020.313_52;
const JD_J2000 = 2_451_545.0;

/** Besselian epoch of a time in TDB seconds since J2000. */
export const besselianYear = (tdbSeconds: number): number =>
  1900 + (JD_J2000 + tdbSeconds / 86_400 - JD_B1900) / BESSELIAN_YEAR_DAYS;

/** Eccentric anomaly from the mean anomaly (radians) by Newton's method, a fixed cap on the iterations. */
export function eccentricAnomaly(m: number, e: number): number {
  const mm = m - TAU * Math.floor(m / TAU);
  let ea = e < 0.8 ? mm : Math.PI;
  for (let k = 0; k < 50; k++) {
    const d = (ea - e * Math.sin(ea) - mm) / (1 - e * Math.cos(ea));
    ea -= d;
    if (Math.abs(d) < 1e-14) break;
  }
  return ea;
}

export interface Relative {
  /** Position angle, degrees in [0, 360), north through east. */
  thetaDeg: number;
  /** Separation, arcseconds. */
  rhoArcsec: number;
  /** Offsets of the secondary from the primary, arcseconds: north (dDec) and east (dRA cos Dec). */
  northArcsec: number;
  eastArcsec: number;
}

/** The secondary's place relative to the primary at a Besselian epoch. */
export function relativePosition(o: VisualOrbit, epochYr: number): Relative {
  const ea = eccentricAnomaly((TAU * (epochYr - o.tPeriYr)) / o.periodYr, o.e);
  const x = Math.cos(ea) - o.e;
  const y = Math.sqrt(1 - o.e * o.e) * Math.sin(ea);
  const [w, n, i] = [o.omegaDeg * DEG, o.nodeDeg * DEG, o.iDeg * DEG];
  const a = o.aArcsec;
  // Thiele-Innes constants
  const A = a * (Math.cos(w) * Math.cos(n) - Math.sin(w) * Math.sin(n) * Math.cos(i));
  const B = a * (Math.cos(w) * Math.sin(n) + Math.sin(w) * Math.cos(n) * Math.cos(i));
  const F = a * (-Math.sin(w) * Math.cos(n) - Math.cos(w) * Math.sin(n) * Math.cos(i));
  const G = a * (-Math.sin(w) * Math.sin(n) + Math.cos(w) * Math.cos(n) * Math.cos(i));
  const north = A * x + F * y;
  const east = B * x + G * y;
  const theta = Math.atan2(east, north) / DEG;
  return {
    thetaDeg: theta < 0 ? theta + 360 : theta,
    rhoArcsec: Math.hypot(north, east),
    northArcsec: north,
    eastArcsec: east,
  };
}

/**
 * The direction (ICRS, degrees) a position angle and separation away from (raDeg, decDeg): the unit vector moved along
 * the local north and east by the offset and normalised, exact for any offset under a few degrees.
 */
export function offsetDirection(
  raDeg: number,
  decDeg: number,
  northArcsec: number,
  eastArcsec: number,
): { raDeg: number; decDeg: number } {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const u = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const east = [-Math.sin(ra), Math.cos(ra), 0];
  const north = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  const dn = Math.tan((northArcsec / 3600) * DEG);
  const de = Math.tan((eastArcsec / 3600) * DEG);
  const p = u.map((c, k) => c + dn * north[k]! + de * east[k]!);
  const r = Math.hypot(p[0]!, p[1]!, p[2]!);
  const outRa = Math.atan2(p[1]!, p[0]!) / DEG;
  return { raDeg: outRa < 0 ? outRa + 360 : outRa, decDeg: Math.asin(p[2]! / r) / DEG };
}
