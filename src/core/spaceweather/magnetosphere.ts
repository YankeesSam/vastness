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

// T-268 (VN-SCN-020): the shapes the scene revolves into surfaces.

/** Magnetopause drawn to this angle from the Sun-Earth line (rad); beyond it the tail runs off. */
export const MAGNETOPAUSE_THETA_MAX = (150 * Math.PI) / 180;
/** Bow shock drawn to this angle (rad). */
export const BOW_SHOCK_THETA_MAX = (130 * Math.PI) / 180;

/**
 * A surface of revolution about the Sun line sampled at n + 1 angles from 0 to thetaMax: (rho, x) pairs, rho the
 * distance from the axis and x the sunward distance, in the units of r.
 */
export function revolvedProfile(r: (theta: number) => number, thetaMax: number, n: number): Float64Array {
  const out = new Float64Array(2 * (n + 1));
  for (let i = 0; i <= n; i++) {
    const th = (thetaMax * i) / n;
    const d = r(th);
    out[2 * i] = d * Math.sin(th);
    out[2 * i + 1] = d * Math.cos(th);
  }
  return out;
}

/** The magnetopause of m as (rho, x) pairs in Earth radii (Shue 1998). */
export function magnetopauseProfile(m: Magnetosphere, n: number): Float64Array {
  return revolvedProfile((th) => magnetopauseRadius(m.dp, m.bz, th), MAGNETOPAUSE_THETA_MAX, n);
}

/** The bow shock of m as (rho, x) pairs in Earth radii (Farris 1991 conic); null when the wind is sub-magnetosonic. */
export function bowShockProfile(m: Magnetosphere, n: number): Float64Array | null {
  if (!Number.isFinite(m.bowShock)) return null;
  return revolvedProfile((th) => bowShockRadius(m.bowShock, th), BOW_SHOCK_THETA_MAX, n);
}

/**
 * The Van Allen belts at their usual L-shells (dipole field lines r = L cos^2(lat), Earth radii): the inner, proton
 * belt about L 1.2 to 2 (1,000 to 6,000 km up), the slot, and the outer, electron belt about L 3 to 7 (13,000 to
 * 38,000 km), as NASA's Van Allen Probes mission describes them; the belts swell and shrink with storms.
 */
export const VAN_ALLEN = {
  inner: { lIn: 1.2, lOut: 2 },
  outer: { lIn: 3, lOut: 7 },
} as const;

/**
 * A belt's cross-section in the magnetic meridian as a closed outline of (rho, z) pairs, rho from the dipole axis and
 * z along it (Earth radii): the field line L = lOut from latitude -c to c, then L = lIn back from c to -c, where c is
 * the latitude at which the outer line comes down to radius lIn (cos^2 c = lIn / lOut). n points per line.
 */
export function beltOutline(lIn: number, lOut: number, n: number): Float64Array {
  const c = Math.acos(Math.sqrt(lIn / lOut));
  const out = new Float64Array(4 * n);
  for (let i = 0; i < n; i++) {
    const lat = -c + (2 * c * i) / (n - 1);
    const r = lOut * Math.cos(lat) ** 2;
    out[2 * i] = r * Math.cos(lat);
    out[2 * i + 1] = r * Math.sin(lat);
  }
  for (let i = 0; i < n; i++) {
    const lat = c - (2 * c * i) / (n - 1);
    const r = lIn * Math.cos(lat) ** 2;
    out[2 * n + 2 * i] = r * Math.cos(lat);
    out[2 * n + 2 * i + 1] = r * Math.sin(lat);
  }
  return out;
}

/**
 * Earth's geomagnetic north pole (the dipole axis), IGRF-13 at 2020.0: 80.65 deg N, 72.68 deg W, as a body-fixed
 * unit vector (x toward the prime meridian, z north).
 */
export function dipoleAxis(out: Float64Array): Float64Array {
  const lat = (80.65 * Math.PI) / 180;
  const lon = (-72.68 * Math.PI) / 180;
  out[0] = Math.cos(lat) * Math.cos(lon);
  out[1] = Math.cos(lat) * Math.sin(lon);
  out[2] = Math.sin(lat);
  return out;
}

/**
 * Jupiter's magnetopause standoff in Jupiter radii: compressed near 45 and expanded near 100 by the solar wind
 * pressure at 5.2 AU, which no one measures upstream in real time (Joy et al. 2002 found it bimodal between them).
 */
export const JUPITER_STANDOFF = { compressed: 45, expanded: 100 } as const;
/** Flaring of Jupiter's drawn magnetopause; its dayside is blunter than Earth's, and its shape here is schematic. */
export const JUPITER_ALPHA = 0.5;

/** Jupiter's magnetopause for standoff r0 (Jupiter radii) as (rho, x) pairs. */
export function jupiterMagnetopauseProfile(r0: number, n: number): Float64Array {
  return revolvedProfile((th) => r0 * (2 / (1 + Math.cos(th))) ** JUPITER_ALPHA, MAGNETOPAUSE_THETA_MAX, n);
}
