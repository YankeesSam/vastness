// VN-SCN-006: Saturn's rings, drawn from published ring structure rather than an image. Radii, normal optical
// depths and albedos are the NASA NSSDCA Saturnian Rings Fact Sheet (D. R. Williams, updated 2022-04-19,
// https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html); where it gives a range we take its midpoint.
// The rings lie in Saturn's equator plane, whose pole is the IAU WGCCRE 2015 model (Archinal et al. 2018).
// Rings narrower than 1,000 km (the F ring, ringlets and gaps the fact sheet lists by one radius) are left out; the
// D ring (optical depth 1e-5) is invisible and left out too. Pure: no three.js or DOM.

import { eclipticFromEquatorial } from "./frames.ts";
import { rotationAngles } from "./rotation.ts";

export interface Ring {
  name: string;
  innerKm: number;
  outerKm: number;
  /** Normal optical depth (fact sheet range midpoint). */
  tau: number;
  /** Albedo (fact sheet range midpoint). */
  albedo: number;
}

export const SATURN_RINGS: readonly Ring[] = [
  { name: "C", innerKm: 74_658, outerKm: 91_975, tau: 0.2, albedo: 0.21 },
  { name: "B", innerKm: 91_975, outerKm: 117_507, tau: 1.45, albedo: 0.5 },
  { name: "Cassini division", innerKm: 117_507, outerKm: 122_340, tau: 0.05, albedo: 0.3 },
  { name: "A", innerKm: 122_340, outerKm: 136_780, tau: 0.7, albedo: 0.5 },
];

export const RINGS_INNER_KM = SATURN_RINGS[0]!.innerKm;
export const RINGS_OUTER_KM = SATURN_RINGS[SATURN_RINGS.length - 1]!.outerKm;

/** The ring at radius `rKm`, or null in a gap or outside the rings. */
export function ringAt(rKm: number): Ring | null {
  for (const r of SATURN_RINGS) if (rKm >= r.innerKm && rKm < r.outerKm) return r;
  return null;
}

/**
 * Opacity of the rings at radius `rKm` seen at `mu` (the cosine of the angle between the line of sight and the ring
 * normal; 1 face-on): 1 - exp(-tau / mu), so rings thicken towards edge-on.
 */
export function ringOpacity(rKm: number, mu = 1): number {
  const r = ringAt(rKm);
  if (!r) return 0;
  return 1 - Math.exp(-r.tau / Math.max(1e-3, Math.abs(mu)));
}

const DEG = Math.PI / 180;
const SECONDS_PER_CENTURY = 36525 * 86400;

/**
 * Saturn's north pole as a unit vector in ecliptic J2000 at TDB seconds since J2000: IAU WGCCRE 2015,
 * right ascension 40.589 - 0.036 T, declination 83.537 - 0.004 T degrees (T in Julian centuries).
 */
export function saturnPole(tdb: number, out: Float64Array = new Float64Array(3)): Float64Array {
  const T = tdb / SECONDS_PER_CENTURY;
  const ra = (40.589 - 0.036 * T) * DEG;
  const dec = (83.537 - 0.004 * T) * DEG;
  const eq = new Float64Array([Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)]);
  return eclipticFromEquatorial(eq, out);
}

// VN-SCN-019: the faint rings of Jupiter, Uranus and Neptune, from the PDS Rings Node ring tables
// (https://pds-rings.seti.org/jupiter/jupiter_tables.html, uranus_tables.html, neptune_tables.html) and the NASA
// NSSDCA ring fact sheets (jupringfact, uranringfact, nepringfact; D. R. Williams). Radii are from the planet's
// centre; where a width or optical depth is given as a range we take its midpoint. The rings lie in each planet's
// equator plane, whose pole is the IAU WGCCRE 2015 model (data/rotation.json, src/core/rotation.ts).

export interface FaintRing {
  name: string;
  innerKm: number;
  outerKm: number;
  /** Normal optical depth (range midpoint). */
  tau: number;
  /** Arcs inside the ring (Neptune's Adams ring), denser than the ring itself. */
  arcs?: boolean;
}

/** A band of width `w` km centred on radius `r` km. */
function band(name: string, r: number, w: number, tau: number, arcs?: boolean): FaintRing {
  return { name, innerKm: r - w / 2, outerKm: r + w / 2, tau, ...(arcs ? { arcs } : {}) };
}

export interface FaintRingSystem {
  /** Horizons ID of the planet. */
  planet: number;
  rings: readonly FaintRing[];
  /** Display colour (linear RGB): Jupiter's dust is reddish, Uranus's and Neptune's rings dark grey. */
  color: readonly [number, number, number];
}

export const FAINT_RINGS: readonly FaintRingSystem[] = [
  {
    planet: 599,
    color: [0.78, 0.62, 0.5],
    rings: [
      { name: "Halo", innerKm: 92_000, outerKm: 122_500, tau: 1e-6 },
      { name: "Main", innerKm: 122_500, outerKm: 128_940, tau: 5.9e-6 },
    ],
  },
  {
    planet: 799,
    color: [0.6, 0.62, 0.66],
    rings: [
      band("6", 41_837, 1.6, 0.3),
      band("5", 42_234, 2.2, 0.5),
      band("4", 42_571, 2.5, 0.3),
      band("Alpha", 44_718, 7, 0.35),
      band("Beta", 45_661, 8, 0.2),
      band("Eta", 47_176, 1.6, 0.25),
      band("Gamma", 47_627, 2.5, 1.8),
      band("Delta", 48_300, 6, 0.45),
      band("Epsilon", 51_149, 58, 1.4),
    ],
  },
  {
    planet: 899,
    color: [0.62, 0.58, 0.56],
    rings: [
      band("Galle", 41_900, 2_000, 1e-4),
      band("Le Verrier", 53_200, 113, 0.015),
      { name: "Lassell", innerKm: 53_257, outerKm: 57_200, tau: 1.5e-4 },
      band("Adams", 62_932, 35, 0.0045, true),
    ],
  },
];

/**
 * Neptune's Adams ring arcs as Voyager 2 saw them in August 1989 (Porco 1991, Science 253, 995): longitude ranges in
 * degrees at the epoch 1989-08-18T00:00 UTC, leading (Courage) to trailing (Fraternite), optical depth about 0.1. They
 * are carried forward at the arcs' mean motion, 820.1194 deg/day (Dumas et al. 1999, Nature 400, 733). Longitudes
 * here are measured from the ascending node of Neptune's equator on the ICRF equator; Porco measured from the B1950
 * equator, a few degrees apart. Since 1989 Liberte and Courage have shifted and faded (de Pater et al. 2005, 2018),
 * so the arcs after 1989 are indicative of their layout, not of where each one is.
 */
export const ADAMS_ARCS: readonly { name: string; fromDeg: number; toDeg: number }[] = [
  { name: "Fraternite", fromDeg: 247, toDeg: 257 },
  { name: "Egalite 1", fromDeg: 260.5, toDeg: 263.5 },
  { name: "Egalite 2", fromDeg: 264, toDeg: 265.5 },
  { name: "Liberte", fromDeg: 274, toDeg: 278 },
  { name: "Courage", fromDeg: 283.5, toDeg: 284.5 },
];
export const ADAMS_ARC_TAU = 0.1;
/** Mean motion of the Adams arcs, degrees per day. */
export const ADAMS_ARC_RATE = 820.1194;
/** 1989-08-18T00:00 UTC as TDB seconds since J2000 (UTC + 56.184 s). */
const ADAMS_EPOCH = -327_326_400 + 56.184;

/** How far (degrees, in [0, 360)) the Adams arcs have moved along the ring since the 1989 epoch at TDB time t. */
export function adamsArcShift(t: number): number {
  const d = (t - ADAMS_EPOCH) / 86400;
  return (((d * ADAMS_ARC_RATE) % 360) + 360) % 360;
}

/**
 * Opacity a faint ring is drawn with, from the optical depth it presents to one pixel (its normal optical depth times
 * the fraction of the pixel it covers, so a 2 km ring seen from afar is a faint hairline): 0.4 x^1.5 + 0.015 with
 * x = (log10 tau + 7) / 7 clamped to [0, 1], so 0.015 at tau 1e-7 and 0.415 at tau 1. The real rings would be all
 * but invisible (Jupiter's at tau 1e-6); this keeps them faint but findable, the broad dusty sheets fainter than the
 * dense narrow rings. The ring shader (src/scene/bodies/Rings.tsx) computes the same.
 */
export function faintAlpha(tau: number): number {
  const x = Math.min(1, Math.max(0, (Math.log10(Math.max(tau, 1e-12)) + 7) / 7));
  return 0.4 * x ** 1.5 + 0.015;
}

const ringAng = new Float64Array(3);
const ringEq = new Float64Array(3);

/**
 * The ring plane of planet `id` at TDB time t: its pole and the ascending node of its equator on the ICRF equator,
 * unit vectors in ecliptic J2000. False when the planet has no rotation model.
 */
export function ringPlane(id: number, t: number, pole: Float64Array, node: Float64Array): boolean {
  if (!rotationAngles(id, t, ringAng)) return false;
  const a = ringAng[0]! * DEG;
  const dec = ringAng[1]! * DEG;
  const p = ringEq;
  p[0] = Math.cos(dec) * Math.cos(a);
  p[1] = Math.cos(dec) * Math.sin(a);
  p[2] = Math.sin(dec);
  eclipticFromEquatorial(p, pole);
  p[0] = -Math.sin(a);
  p[1] = Math.cos(a);
  p[2] = 0;
  eclipticFromEquatorial(p, node);
  return true;
}
