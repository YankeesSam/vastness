import { AU_KM, BODIES } from "./constants.ts";
import { boundary, boundaryRadiusAu } from "./heliosphere.ts";

// T-293 (VN-INF-026): how empty the space around the camera is, in atoms or molecules per cm^3: an atmosphere thinning
// with height as exp(-h/H), the solar wind thinning as 1/r^2 from L1, and the interstellar medium past the heliopause.
// Surface (1 bar for the giants) densities are n = P / (k T) from the pressures and temperatures, and the scale
// heights, of NASA's Planetary Fact Sheets (Williams, NSSDCA); Titan's from Huygens HASI (Fulchignoni et al. 2005).
// Real upper atmospheres are hot and thin more slowly than one scale height says, which the panel states.
// Pure: no three.js or DOM.

/** Boltzmann's constant, J/K (exact, SI 2019). */
const K_B = 1.380649e-23;

export interface Air {
  readonly id: number;
  readonly name: string;
  /** Pressure at the surface or, for the giants, the 1 bar level, Pa. */
  readonly pa: number;
  readonly tempK: number;
  readonly scaleKm: number;
}

export const AIRS: readonly Air[] = [
  { id: 299, name: "Venus", pa: 9.2e6, tempK: 737, scaleKm: 15.9 },
  { id: 399, name: "Earth", pa: 101_400, tempK: 288, scaleKm: 8.5 },
  { id: 499, name: "Mars", pa: 636, tempK: 214, scaleKm: 11 },
  { id: 599, name: "Jupiter", pa: 1e5, tempK: 165, scaleKm: 27 },
  { id: 606, name: "Titan", pa: 146_700, tempK: 93.65, scaleKm: 20.6 },
  { id: 699, name: "Saturn", pa: 1e5, tempK: 134, scaleKm: 59.5 },
  { id: 799, name: "Uranus", pa: 1e5, tempK: 76, scaleKm: 27.7 },
  { id: 899, name: "Neptune", pa: 1e5, tempK: 72, scaleKm: 19.7 },
];

/** Molecules per cm^3 at the base of an atmosphere. */
export const baseDensity = (a: Air): number => (a.pa / (K_B * a.tempK)) * 1e-6;

/** Air at sea level (VN-INF-026). */
export const SEA_LEVEL_AIR = 2.5e19;
/** The best laboratory vacuum: the cryogenic antiproton trap of Gabrielse et al., under 100 atoms per cm^3 (tf.nist.gov/general/pdf/899.pdf). */
export const BEST_VACUUM = 100;
/** The local interstellar medium (VN-INF-026). */
export const INTERSTELLAR = 0.1;
/** The solar wind at L1 when no measurement covers the time: a usual value. */
export const TYPICAL_WIND = 5;
/** L1's distance from the Sun, AU. */
const L1_AU = 0.99;
/** Nearer than this the corona is denser than 1/r^2 from L1 gives, km. */
export const CORONA_KM = 20 * BODIES[10].radiusKm;

export interface Surroundings {
  /** Camera from the Sun, km, ecliptic J2000. */
  sun: ArrayLike<number>;
  /** The body with an atmosphere whose air is densest at the camera (AIRS), and the height above its surface, km. */
  air: Air | null;
  heightKm: number;
  /** Solar wind protons per cm^3 measured at L1, or null. */
  windL1: number | null;
}

export type Medium = "air" | "corona" | "wind" | "interstellar";

export interface Emptiness {
  /** Atoms or molecules per cm^3. */
  perCm3: number;
  /** What most of it is. */
  medium: Medium;
}

/** Density of one atmosphere at a height above its surface. */
export const airDensity = (a: Air, heightKm: number): number =>
  baseDensity(a) * Math.exp(-Math.max(0, heightKm) / a.scaleKm);

export function emptiness(s: Surroundings): Emptiness {
  const x = s.sun[0]!;
  const y = s.sun[1]!;
  const z = s.sun[2]!;
  const r = Math.max(Math.hypot(x, y, z), BODIES[10].radiusKm);
  const au = r / AU_KM;
  const outside = au > boundaryRadiusAu(boundary("heliopause"), [x / r, y / r, z / r]);
  const space = outside ? INTERSTELLAR : (s.windL1 ?? TYPICAL_WIND) * (L1_AU / au) ** 2;
  const air = s.air ? airDensity(s.air, s.heightKm) : 0;
  return {
    perCm3: air + space,
    medium: air > space ? "air" : outside ? "interstellar" : r < CORONA_KM ? "corona" : "wind",
  };
}

const SUPER = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** Two figures: "0.0052", "5.1", "230", "2.5 × 10¹⁹". */
export function formatCount(n: number): string {
  if (n >= 1e5) {
    const [m, e] = n.toExponential(1).split("e+") as [string, string];
    return `${m} × 10${[...e].map((d) => SUPER[Number(d)]!).join("")}`;
  }
  return Number(n.toPrecision(2)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}
