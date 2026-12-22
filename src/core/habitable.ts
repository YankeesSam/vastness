// T-270 (VN-SCN-022): the habitable zone and the frost line. Pure: no three.js or DOM.
//
// Habitable zone: Kopparapu et al. 2013, ApJ 765, 131 (arXiv:1301.6674v2), Eq. 2 and 3 with Table 3's coefficients:
// S_eff = S_eff_sun + a T + b T^2 + c T^3 + d T^4, T = Teff - 5780 K, and d = sqrt(L / S_eff) AU (L in solar units).
// The conservative zone runs from the runaway greenhouse limit (inner) to the maximum greenhouse limit (outer); for the
// Sun 0.97 to 1.70 AU (their Table 2). The fits are for 2600 K <= Teff <= 7200 K; outside, the zone is still given and
// flagged.
//
// Frost line: Hayashi 1981 (Prog. Theor. Phys. Suppl. 70, 35), the optically thin nebula's temperature
// T = 280 K (r / 1 AU)^(-1/2) (L / L_sun)^(1/4), ice condensing at 170 K: r = (280/170)^2 sqrt(L) = 2.7 AU for the Sun.

import { neighbourLuminosity, type Neighbour } from "./neighbours.ts";

/** The temperature Kopparapu et al. 2013 take for the Sun, K. */
export const SUN_TEFF_K = 5780;
export const FIT_MIN_K = 2600;
export const FIT_MAX_K = 7200;

/** Table 3: S_eff_sun, a, b, c, d. */
const RUNAWAY = [1.0512, 1.3242e-4, 1.5418e-8, -7.9895e-12, -1.8328e-15] as const;
const MOIST = [1.014, 8.1774e-5, 1.7063e-9, -4.3241e-12, -6.6462e-16] as const;
const MAXIMUM = [0.3438, 5.8942e-5, 1.6558e-9, -3.0045e-12, -5.2983e-16] as const;

export interface HabitableZone {
  /** Runaway greenhouse limit, AU (the conservative inner edge). */
  readonly innerAu: number;
  /** Moist greenhouse (water loss) limit, AU. */
  readonly moistAu: number;
  /** Maximum greenhouse limit, AU (the conservative outer edge). */
  readonly outerAu: number;
  /** Teff outside the fits' 2600-7200 K. */
  readonly outsideFit: boolean;
}

function seff(c: readonly [number, number, number, number, number], teffK: number): number {
  const t = teffK - SUN_TEFF_K;
  return c[0] + t * (c[1] + t * (c[2] + t * (c[3] + t * c[4])));
}

/** The zone for a star of effective temperature teffK and luminosity lum (solar units). */
export function habitableZone(teffK: number, lum: number): HabitableZone {
  return {
    innerAu: Math.sqrt(lum / seff(RUNAWAY, teffK)),
    moistAu: Math.sqrt(lum / seff(MOIST, teffK)),
    outerAu: Math.sqrt(lum / seff(MAXIMUM, teffK)),
    outsideFit: teffK < FIT_MIN_K || teffK > FIT_MAX_K,
  };
}

export const SUN_ZONE: HabitableZone = habitableZone(SUN_TEFF_K, 1);

/** Hayashi 1981: the nebula's temperature at 1 AU from the Sun, and where water ice condenses, K. */
export const NEBULA_1AU_K = 280;
export const FROST_K = 170;

/** The frost line for a star of luminosity lum (solar units), AU. */
export const frostLineAu = (lum: number): number => (NEBULA_1AU_K / FROST_K) ** 2 * Math.sqrt(lum);

export const SUN_FROST_AU = frostLineAu(1);

/** A neighbour star's zone from its luminosity (radius and temperature) and temperature; null without both. */
export function hostZone(s: Neighbour): HabitableZone | null {
  const lum = neighbourLuminosity(s);
  return lum === null || !s.teff ? null : habitableZone(s.teff.k, lum);
}

/** "Habitable zone 0.98-1.71 AU" (conservative, Kopparapu et al. 2013). */
export function zoneLabel(z: HabitableZone): string {
  const d = z.outerAu < 0.1 ? 3 : 2; // a red dwarf's zone is hundredths of an AU wide
  return `Habitable zone ${z.innerAu.toFixed(d)}–${z.outerAu.toFixed(d)} AU${z.outsideFit ? " (extrapolated)" : ""}`;
}

/** "Frost line 2.7 AU". */
export const frostLabel = (au: number): string => `Frost line ${au.toFixed(1)} AU`;
