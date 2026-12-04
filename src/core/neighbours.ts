// VN-EXT-026: named stars of the solar neighbourhood (data/neighbours.json): common names with ICRS positions and
// parallaxes from SIMBAD (mostly Gaia DR3; the brightest from the Hipparcos reduction of van Leeuwen 2007, as SIMBAD
// gives them), placed at their distances like the Gaia neighbourhood (sky/gaia.ts) and labelled with them. Several
// (Sirius, Vega, Arcturus, ...) are too bright for Gaia's set, so the scene draws a mark of its own for each.
// Pure: no three.js or DOM.

import raw from "../../data/neighbours.json";
import { eclipticFromEquatorial } from "./frames.ts";
import { PC_KM } from "./sky/gaia.ts";

/** Light-years per parsec (IAU: 1 pc = 648000/pi AU; 1 ly = Julian year x c). */
export const LY_PC = 3.261_563_777;

export interface Neighbour {
  readonly name: string;
  /** SIMBAD identifier the values were taken under. */
  readonly simbad: string;
  /** ICRS, degrees. */
  readonly raDeg: number;
  readonly decDeg: number;
  /** Parallax, milliarcseconds. */
  readonly plxMas: number;
  readonly spType: string;
  /** Apparent V magnitude from Earth, where SIMBAD gives one. */
  readonly vmag?: number;
}

/** Nearest first. */
export const NEIGHBOURS: readonly Neighbour[] = [...(raw.stars as Neighbour[])].sort((a, b) => b.plxMas - a.plxMas);

const DEG = Math.PI / 180;

/** Distance, parsecs. */
export const neighbourPc = (s: Neighbour): number => 1000 / s.plxMas;

/** Position from the Sun, km, ecliptic J2000. */
export function neighbourPosition(s: Neighbour, out: Float64Array): Float64Array {
  const r = neighbourPc(s) * PC_KM;
  const ra = s.raDeg * DEG;
  const dec = s.decDeg * DEG;
  const eq = [r * Math.cos(dec) * Math.cos(ra), r * Math.cos(dec) * Math.sin(ra), r * Math.sin(dec)];
  return eclipticFromEquatorial(eq, out);
}

const FORMAT = new Intl.NumberFormat("en-US", { minimumSignificantDigits: 3, maximumSignificantDigits: 3 });
const three = (x: number): string => FORMAT.format(x);

const distance = (s: Neighbour): string => {
  const pc = neighbourPc(s);
  return `${three(pc * LY_PC)} ly (${three(pc)} pc)`;
};

/** "Proxima Centauri · 4.25 ly (1.30 pc)". */
export const neighbourLabel = (s: Neighbour): string => `${s.name} · ${distance(s)}`;

/**
 * VN-EXT-027: the nearest known black hole, Gaia BH1 (El-Badry et al. 2023): a Sun-like star orbiting a black hole of
 * about 9.6 solar masses, found from the star's Gaia DR3 astrometric orbit. Placed from the star's Gaia DR3 position
 * and parallax (data/neighbours.json, as SIMBAD gives them).
 */
export const BLACK_HOLES: readonly Neighbour[] = raw.blackHoles as Neighbour[];

/** "Gaia BH1 · black hole · 1,580 ly (483 pc)". */
export const blackHoleLabel = (s: Neighbour): string => `${s.name} · black hole · ${distance(s)}`;

/** Label priority: brighter (as seen from Earth) first, so the familiar names win where labels overlap. */
export const neighbourPriority = (s: Neighbour): number => -(s.vmag ?? 20);
