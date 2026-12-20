// T-267 (VN-SCN-020): Earth's magnetopause and bow shock from the solar wind measured at L1 for the time shown.
//
// Magnetopause: Shue et al. (1998, JGR 103, 17691), r(theta) = r0 (2 / (1 + cos theta))^alpha, theta from the
// Sun-Earth line, with r0 = (10.22 + 1.29 tanh(0.184 (Bz + 8.14))) Dp^(-1/6.6) and
// alpha = (0.58 - 0.007 Bz)(1 + 0.024 ln Dp); Bz in nT (GSM), Dp the solar wind dynamic pressure in nPa.
//
// Bow shock: the subsolar standoff from the magnetopause standoff by the gas-dynamic relation of Farris & Russell
// (1994, JGR 99, 17681), Rbs = Rmp (1 + 1.1 ((g - 1) M^2 + 2) / ((g + 1)(M^2 - 1))), g = 5/3, M the fast
// magnetosonic Mach number from the measured density, speed and field with a nominal sound speed (SWPC serves no
// temperature hourly); its shape the conic of Farris et al. (1991), eccentricity 0.81, focus at Earth.
// All distances in Earth radii.

import type { SolarWindHour } from "./types";

/** Proton mass times 1 cm^-3 times (1 km/s)^2, in nPa: Dp = 1.6726e-6 n v^2. */
const DP_UNIT = 1.6726e-6;
/** Alfven speed in km/s for B in nT and n in cm^-3: vA = 21.81 B / sqrt(n). */
const VA_UNIT = 21.81;
/** Nominal solar wind sound speed (km/s): about 50 for proton and electron temperatures near 1e5 K. */
export const SOUND_SPEED = 50;
/** Nominal IMF magnitude (nT) when the hour has none. */
export const NOMINAL_BT = 5;
const GAMMA = 5 / 3;
/** Bow shock conic eccentricity (Farris et al. 1991). */
export const BOW_SHOCK_ECC = 0.81;

/** Solar wind dynamic pressure (nPa) of protons at density n (cm^-3) and speed v (km/s). */
export function dynamicPressure(n: number, v: number): number {
  return DP_UNIT * n * v * v;
}

/** Shue et al. (1998) flaring exponent alpha. */
export function shueAlpha(dp: number, bz: number): number {
  return (0.58 - 0.007 * bz) * (1 + 0.024 * Math.log(dp));
}

/** Shue et al. (1998) magnetopause distance (Earth radii) at angle theta (rad) from the Sun-Earth line. */
export function magnetopauseRadius(dp: number, bz: number, theta: number): number {
  const r0 = (10.22 + 1.29 * Math.tanh(0.184 * (bz + 8.14))) * dp ** (-1 / 6.6);
  return r0 * (2 / (1 + Math.cos(theta))) ** shueAlpha(dp, bz);
}

/** Fast magnetosonic Mach number of wind at density n (cm^-3), speed v (km/s) and field bt (nT). */
export function magnetosonicMach(n: number, v: number, bt: number): number {
  const va = (VA_UNIT * bt) / Math.sqrt(n);
  return v / Math.sqrt(va * va + SOUND_SPEED * SOUND_SPEED);
}

/** Subsolar bow shock distance from the magnetopause standoff (Farris & Russell 1994); Infinity for M <= 1. */
export function bowShockStandoff(rmp: number, mach: number): number {
  const m2 = mach * mach;
  if (m2 <= 1) return Infinity;
  return rmp * (1 + (1.1 * ((GAMMA - 1) * m2 + 2)) / ((GAMMA + 1) * (m2 - 1)));
}

/** Bow shock distance (Earth radii) at angle theta from the Sun-Earth line, for subsolar standoff rbs. */
export function bowShockRadius(rbs: number, theta: number): number {
  return (rbs * (1 + BOW_SHOCK_ECC)) / (1 + BOW_SHOCK_ECC * Math.cos(theta));
}

export interface Magnetosphere {
  /** Solar wind dynamic pressure, nPa. */
  dp: number;
  /** IMF Bz used, nT. */
  bz: number;
  /** Magnetopause subsolar standoff r0 and flaring alpha (Shue 1998). */
  standoff: number;
  alpha: number;
  /** Fast magnetosonic Mach number and subsolar bow shock distance (Earth radii). */
  mach: number;
  bowShock: number;
  /** Inputs the hour lacked and that were taken as nominal (Bz 0, Bt NOMINAL_BT). */
  nominal: Array<"bz" | "bt">;
}

/** The magnetosphere for one measured hour, or null when the hour has no density or speed. */
export function magnetosphereOf(h: SolarWindHour | null): Magnetosphere | null {
  if (!h || h.density === null || h.speed === null || !(h.density > 0) || !(h.speed > 0)) return null;
  const nominal: Array<"bz" | "bt"> = [];
  if (h.bz === null) nominal.push("bz");
  if (h.bt === null) nominal.push("bt");
  const bz = h.bz ?? 0;
  const bt = h.bt ?? NOMINAL_BT;
  const dp = dynamicPressure(h.density, h.speed);
  const standoff = magnetopauseRadius(dp, bz, 0);
  const mach = magnetosonicMach(h.density, h.speed, bt);
  return { dp, bz, standoff, alpha: shueAlpha(dp, bz), mach, bowShock: bowShockStandoff(standoff, mach), nominal };
}
