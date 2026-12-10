import { J2000_JD, SECONDS_PER_DAY, ttFromTdb } from "./scales.ts";

// VN-INF-012: Mars time from the Mars24 algorithm (Allison and McEwen 2000, Planet. Space Sci. 48, 215; NASA GISS
// Mars24 "Algorithm and Worked Examples", equations B-1..C-4): Mars Sol Date, Airy mean time, local mean and true
// solar time at a longitude, the equation of time and the areocentric solar longitude Ls. Pure.

const DEG = Math.PI / 180;

/** Perturbers of the equation of centre (B-3): amplitude deg, period Julian years, phase deg. */
const PBS: readonly (readonly [number, number, number])[] = [
  [0.0071, 2.2353, 49.409],
  [0.0057, 2.7543, 168.173],
  [0.0039, 1.1177, 191.837],
  [0.0037, 15.7866, 21.736],
  [0.0021, 2.1354, 15.704],
  [0.002, 2.4694, 95.528],
  [0.0018, 32.8493, 49.095],
];

const mod = (x: number, m: number): number => ((x % m) + m) % m;

export interface MarsTime {
  /** Mars Sol Date (C-2's bracket). */
  msd: number;
  /** Airy mean time (Mars prime meridian), hours. */
  mstH: number;
  /** Local mean solar time, hours. */
  lmstH: number;
  /** Local true solar time, hours. */
  ltstH: number;
  /** Equation of time, degrees. */
  eotDeg: number;
  /** Areocentric solar longitude, degrees 0..360. */
  lsDeg: number;
}

/** At TDB seconds t (TT within 2 ms) and planetocentric east longitude, degrees. */
export function marsTime(t: number, lonEastDeg: number): MarsTime {
  const jdTt = J2000_JD + ttFromTdb(t) / SECONDS_PER_DAY;
  const dt = jdTt - J2000_JD; // A-6
  const m = (19.3871 + 0.52402073 * dt) * DEG; // B-1
  const alphaFms = 270.3871 + 0.524038496 * dt; // B-2
  let pbs = 0; // B-3
  for (const [a, tau, phi] of PBS) pbs += a * Math.cos(((0.985626 * dt) / tau + phi) * DEG);
  const nuMinusM = // B-4
    (10.691 + 3.0e-7 * dt) * Math.sin(m) +
    0.623 * Math.sin(2 * m) +
    0.05 * Math.sin(3 * m) +
    0.005 * Math.sin(4 * m) +
    0.0005 * Math.sin(5 * m) +
    pbs;
  const lsDeg = mod(alphaFms + nuMinusM, 360); // B-5
  const ls = lsDeg * DEG;
  const eotDeg = 2.861 * Math.sin(2 * ls) - 0.071 * Math.sin(4 * ls) + 0.002 * Math.sin(6 * ls) - nuMinusM; // C-1
  const msd = (jdTt - 2451549.5) / 1.0274912517 + 44796.0 - 0.0009626; // C-2
  const mstH = mod(24 * msd, 24);
  const lonWest = mod(-lonEastDeg, 360);
  const lmstH = mod(mstH - lonWest / 15, 24); // C-3
  const ltstH = mod(lmstH + eotDeg / 15, 24); // C-4
  return { msd, mstH, lmstH, ltstH, eotDeg, lsDeg };
}

/** Hours as hh:mm:ss, rounded to the second. */
export function formatHms(hours: number): string {
  const s = Math.round(hours * 3600) % 86400;
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

/** The northern-hemisphere season Ls falls in (the southern one is opposite). */
export function marsSeason(lsDeg: number): string {
  const l = mod(lsDeg, 360);
  return l < 90 ? "northern spring" : l < 180 ? "northern summer" : l < 270 ? "northern autumn" : "northern winter";
}
