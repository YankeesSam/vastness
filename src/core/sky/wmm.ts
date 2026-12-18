// T-251 (VN-UI-007): the World Magnetic Model (NOAA NCEI and BGS, public domain): the main field from spherical
// harmonics of degree 12, the secular variation linear in time, on the WGS84 ellipsoid. Used to turn a phone's magnetic
// compass heading into a true one: true azimuth = magnetic azimuth + declination. Pure.

import { WMM2025, WMM2025_EPOCH } from "./wmm2025";

const DEG = Math.PI / 180;
const A = 6378.137; // WGS84, km
const F = 1 / 298.257223563;
const E2 = F * (2 - F);
const RE = 6371.2; // the model's reference radius, km
const N = 12;

export interface MagneticField {
  /** North, east and down components (nT) in the geodetic frame. */
  x: number;
  y: number;
  z: number;
  /** Horizontal intensity (nT). */
  h: number;
  /** Declination (east of true north) and inclination (down), degrees. */
  d: number;
  i: number;
}

// index n*(n+1)/2 + m
const idx = (n: number, m: number) => (n * (n + 1)) / 2 + m;

/** The field at a geodetic latitude and east longitude (degrees), height above the ellipsoid (km), decimal year. */
export function magneticField(latDeg: number, lonDeg: number, heightKm: number, year: number): MagneticField {
  const phi = latDeg * DEG;
  const lam = lonDeg * DEG;
  // geodetic to geocentric spherical
  const sp = Math.sin(phi);
  const rc = A / Math.sqrt(1 - E2 * sp * sp);
  const p = (rc + heightKm) * Math.cos(phi);
  const zc = (rc * (1 - E2) + heightKm) * sp;
  const r = Math.hypot(p, zc);
  const psi = Math.asin(zc / r);
  const x = Math.sin(psi);
  const c = Math.max(Math.cos(psi), 1e-12);

  // Schmidt semi-normalised associated Legendre functions of sin(psi) and their derivatives in psi
  const size = idx(N, N) + 1;
  const P = new Float64Array(size);
  const dP = new Float64Array(size);
  P[0] = 1;
  for (let n = 1; n <= N; n++) {
    // diagonal, then the recursion in n for each m (unnormalised, no Condon-Shortley phase)
    P[idx(n, n)] = (2 * n - 1) * c * P[idx(n - 1, n - 1)]!;
    for (let m = 0; m < n; m++) {
      const a = P[idx(n - 1, m)]!;
      const b = n - 2 >= m ? P[idx(n - 2, m)]! : 0;
      P[idx(n, m)] = ((2 * n - 1) * x * a - (n + m - 1) * b) / (n - m);
    }
  }
  for (let n = 1; n <= N; n++)
    for (let m = 0; m <= n; m++) {
      const prev = m <= n - 1 ? P[idx(n - 1, m)]! : 0;
      dP[idx(n, m)] = ((n + m) * prev - n * x * P[idx(n, m)]!) / c;
    }
  // Schmidt factors sqrt(2 (n-m)! / (n+m)!) for m > 0
  for (let n = 1; n <= N; n++)
    for (let m = 1; m <= n; m++) {
      let k = 2;
      for (let j = n - m + 1; j <= n + m; j++) k /= j;
      k = Math.sqrt(k);
      P[idx(n, m)]! *= k;
      dP[idx(n, m)]! *= k;
    }

  const dt = year - WMM2025_EPOCH;
  let bx = 0; // northward in the geocentric frame
  let by = 0;
  let bz = 0;
  for (const [n, m, g0, h0, gd, hd] of WMM2025) {
    const g = g0 + dt * gd;
    const h = h0 + dt * hd;
    const ar = (RE / r) ** (n + 2);
    const cm = Math.cos(m * lam);
    const sm = Math.sin(m * lam);
    const gh = g * cm + h * sm;
    const k = idx(n, m);
    bx -= ar * gh * dP[k]!;
    by += (ar * m * (g * sm - h * cm) * P[k]!) / c;
    bz -= (n + 1) * ar * gh * P[k]!;
  }
  // turn into the geodetic frame
  const t = psi - phi;
  const X = bx * Math.cos(t) - bz * Math.sin(t);
  const Z = bx * Math.sin(t) + bz * Math.cos(t);
  const H = Math.hypot(X, by);
  return { x: X, y: by, z: Z, h: H, d: Math.atan2(by, X) / DEG, i: Math.atan2(Z, H) / DEG };
}

/** Declination, degrees east of true north. */
export const declinationDeg = (latDeg: number, lonDeg: number, heightKm: number, year: number): number =>
  magneticField(latDeg, lonDeg, heightKm, year).d;

/** The decimal year of TDB seconds since J2000 (close enough for the field, which changes slowly). */
export const decimalYear = (t: number): number => 2000 + (t + 43_200) / (365.2425 * 86_400);
