import { centreGm } from "./constants";

// T-114 (VN-SCN-008): the major moons: which IDs they are, their periods (for orbit paths) and when they are shown.
// Positions always come from the ephemeris; the periods only size the sampled span and the distances moons show at.

/** A planet's moon (Horizons x01..x98 for planet x99; not the Moon, 301). */
export const isMoon = (id: number): boolean => id >= 401 && id <= 998 && id % 100 !== 99;

/** The planet (or Pluto) a moon goes round. */
export const moonParent = (id: number): number => id - (id % 100) + 99;

/** Sidereal orbital periods, days: JPL SSD Planetary Satellite Mean Elements (ssd.jpl.nasa.gov/sats/elem). */
export const MOON_PERIOD_DAYS: Readonly<Record<number, number>> = {
  401: 0.31891,
  402: 1.26244,
  501: 1.762732,
  502: 3.525463,
  503: 7.155588,
  504: 16.69044,
  601: 0.942422,
  602: 1.370218,
  603: 1.887802,
  604: 2.736916,
  605: 4.517503,
  606: 15.945448,
  608: 79.331002,
  701: 2.520379,
  702: 4.144176,
  703: 8.705869,
  704: 13.463237,
  705: 1.413479,
  801: 5.876994,
  901: 6.387222,
};

/** A moon's orbit size, km, from its period and its planet system's GM (Kepler's third law). */
export function moonOrbitKm(id: number): number {
  const p = MOON_PERIOD_DAYS[id]! * 86400;
  return Math.cbrt((centreGm(moonParent(id))! * p * p) / (4 * Math.PI * Math.PI));
}

/** A moon is shown within this many orbit sizes of its planet (its orbit is then some 15 px or more on screen). */
export const MOON_SHOWN_ORBITS = 60;

/**
 * Whether a moon is drawn, and so its data asked for: while its layer is on and the camera is near its planet, or
 * while it is selected or the camera goes to it. `orbitKm` is the drawn orbit size.
 */
export function moonShown(layer: boolean, picked: boolean, cameraToPlanetKm: number, orbitKm: number): boolean {
  return picked || (layer && cameraToPlanetKm < MOON_SHOWN_ORBITS * orbitKm);
}
