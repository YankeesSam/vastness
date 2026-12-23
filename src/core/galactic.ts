// T-290 (VN-SCN-033): the Sun's way through the Galaxy, and how fast we move with everything counted. The Sun goes
// about 230 km/s with the Galaxy's turn plus its own motion (U, V, W) = (11.1, 12.24, 7.25) km/s (Schoenrich, Binney
// and Dehnen 2010), so a planet's real path is a stretched corkscrew: Earth's turns once in 51 AU of travel. Over the
// years a trail spans the Sun's path is straight: its curve about the Galaxy bends it 1.5 degrees in a million years.
// Against the cosmic microwave background the Sun moves 369.82 km/s towards galactic (264.021, 48.253) (Planck 2018
// results I, Table 3); that is the Sun's speed, and taking its motion in the Galaxy off gives the Galaxy's own.
// Velocities km/s. Pure.

import { AU_KM } from "./constants";
import { eclipticFromGalactic } from "./ism";
import { unitFromLonLatDeg } from "./sky/galactic";

/** The Galaxy's turn at the Sun, km/s, and the Sun's own motion against it (to the centre, along the turn, north). */
export const GALAXY_TURN = 230;
export const SUN_OWN = [11.1, 12.24, 7.25] as const;
/** The Sun about the Galaxy's centre, galactic axes. */
export const SUN_GALACTIC: readonly number[] = [SUN_OWN[0], GALAXY_TURN + SUN_OWN[1], SUN_OWN[2]];
/** The same, ecliptic J2000. */
export const SUN_GALACTIC_ECL: Readonly<Float64Array> = eclipticFromGalactic(SUN_GALACTIC, new Float64Array(3));

export const SUN_CMB_KMS = 369.82;
/** The Sun against the microwave background, galactic axes. */
export const SUN_CMB: Readonly<Float64Array> = unitFromLonLatDeg(264.021, 48.253).map((x) => x * SUN_CMB_KMS);
/** The Galaxy against the microwave background. */
export const GALAXY_CMB_KMS = Math.hypot(...SUN_CMB.map((x, i) => x - SUN_GALACTIC[i]!));

/** How far the Sun goes in a Julian year, AU. */
export const SUN_AU_A_YEAR = (Math.hypot(...SUN_GALACTIC) * 365.25 * 86_400) / AU_KM;

/** WGS 84 and Earth's turn (IERS nominal), rad/s. */
const EARTH_A = 6378.137;
const EARTH_E2 = 0.00669437999;
const EARTH_SPIN = 7.292115e-5;

/** The speed of the ground at a geodetic latitude (degrees) about Earth's axis, km/s. */
export function groundSpeed(latDeg: number): number {
  const p = (latDeg * Math.PI) / 180;
  return (EARTH_SPIN * EARTH_A * Math.cos(p)) / Math.sqrt(1 - EARTH_E2 * Math.sin(p) ** 2);
}
