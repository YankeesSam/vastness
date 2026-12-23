import { AU_KM } from "./constants.ts";
import { eclipticFromEquatorial } from "./frames.ts";
import { JULIAN_YEAR_S } from "./lighttime.ts";
import { PC_KM } from "./sky/gaia.ts";

// T-285 (VN-SCN-029): two stars that pass through the Oort cloud, on straight lines from their measured position,
// proper motion, parallax and radial velocity. The published closest approaches, which follow the stars through the
// Galaxy's gravity, are kept beside them: the straight line agrees for Scholz's star, 70,000 years back, and passes
// Gliese 710 somewhat nearer (Bailer-Jones et al. 2018 find 0.0555 pc without the Galaxy's pull, 0.0676 with it).
// Pure: no three.js or DOM. km from the Sun, ecliptic J2000.

export interface Flyby {
  readonly id: string;
  readonly name: string;
  /** ICRS, degrees. */
  readonly raDeg: number;
  readonly decDeg: number;
  /** Proper motion, mas/yr (right ascension times cos dec). */
  readonly pmRa: number;
  readonly pmDec: number;
  readonly plxMas: number;
  /** Radial velocity, km/s. */
  readonly rvKmS: number;
  /** The published closest approach: years from now, AU, and its source. */
  readonly published: { readonly years: number; readonly au: number; readonly source: string };
}

export const FLYBYS: readonly Flyby[] = [
  {
    // Astrometry and velocity as adopted by Mamajek et al. 2015 (from Burgasser et al. 2014)
    id: "scholz",
    name: "Scholz's star",
    raDeg: 15 * (7 + 20 / 60 + 3.21 / 3600),
    decDeg: -(8 + 46 / 60 + 51.83 / 3600),
    pmRa: -40.3,
    pmDec: -114.8,
    plxMas: 166,
    rvKmS: 83.1,
    published: { years: -70_400, au: 52_000, source: "Mamajek et al. 2015" },
  },
  {
    // Gaia DR2 4270814637616488064; parallax with the paper's 0.029 mas zero point
    id: "gl710",
    name: "Gliese 710",
    raDeg: 274.961836363,
    decDeg: -1.938612709,
    pmRa: -0.45958,
    pmDec: -0.02791,
    plxMas: 52.5185 + 0.029,
    rvKmS: -14.5254,
    published: { years: 1_281_000, au: 13_900, source: "Bailer-Jones et al. 2018" },
  },
];

export interface FlybyPath {
  /** Position now, km, and velocity, km/s. */
  p: Float64Array;
  v: Float64Array;
  /** The straight line's closest approach: years from now, its distance in AU, and where, km. */
  years: number;
  au: number;
  at: Float64Array;
}

const DEG = Math.PI / 180;

/** The star's straight line past the Sun. */
export function flybyPath(f: Flyby): FlybyPath {
  const ra = f.raDeg * DEG;
  const dec = f.decDeg * DEG;
  const r = (1000 / f.plxMas) * PC_KM;
  const u = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const east = [-Math.sin(ra), Math.cos(ra), 0];
  const north = [-Math.sin(dec) * Math.cos(ra), -Math.sin(dec) * Math.sin(ra), Math.cos(dec)];
  // mas/yr at distance r to km/s
  const k = ((DEG / 3.6e6) * r) / JULIAN_YEAR_S;
  const p = eclipticFromEquatorial(u.map((x) => x * r));
  const v = eclipticFromEquatorial(u.map((x, i) => x * f.rvKmS + k * (f.pmRa * east[i]! + f.pmDec * north[i]!)));
  const t = -(p[0]! * v[0]! + p[1]! * v[1]! + p[2]! * v[2]!) / (v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2);
  const at = Float64Array.from(p, (x, i) => x + t * v[i]!);
  return { p, v, years: t / JULIAN_YEAR_S, au: Math.hypot(at[0]!, at[1]!, at[2]!) / AU_KM, at };
}

const N = new Intl.NumberFormat("en-US");

/** "70,000 years ago", "in 1.28 million years". */
export function flybyWhen(years: number): string {
  const n = Math.abs(years);
  const text = n >= 1e6 ? `${(n / 1e6).toFixed(2)} million years` : `${N.format(Math.round(n / 1000) * 1000)} years`;
  return years < 0 ? `${text} ago` : `in ${text}`;
}

/** "Scholz's star · 52,000 AU from the Sun 70,000 years ago". */
export function flybyLabel(f: Flyby): string {
  const { years, au } = f.published;
  return `${f.name} · ${N.format(au)} AU from the Sun ${flybyWhen(years)}`;
}
