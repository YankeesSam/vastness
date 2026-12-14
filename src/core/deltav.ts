import { AU_KM, BODIES } from "./constants";

// T-292 (VN-INF-025): the delta-v map. Velocity changes, km/s, to leave Earth's orbit for each planet by a Hohmann
// transfer (two burns between circular, coplanar orbits at the planets' mean distances), to escape the Sun from
// Earth's orbit, and to fall onto the Sun's surface, all heliocentric: Earth's own gravity well, the planets' wells
// at arrival and gravity assists are left out. Falling into the Sun costs more than leaving the solar system because
// all of Earth's 29.8 km/s around the Sun has to be cancelled; Parker Solar Probe's Venus flybys did most of that.

const MU = BODIES[10].gmKm3S2;
const R_SUN = BODIES[10].radiusKm;

/** Mean distances from the Sun (semi-major axes), AU: NASA planetary fact sheets (NSSDCA). */
export const PLANET_AU: Readonly<Record<number, number>> = {
  199: 0.387,
  299: 0.723,
  399: 1,
  499: 1.524,
  599: 5.203,
  699: 9.537,
  799: 19.189,
  899: 30.07,
};

/** Circular orbit speed at r (km), km/s. */
export const circular = (r: number, mu = MU): number => Math.sqrt(mu / r);

/** The two burns of a Hohmann transfer between circular orbits r1 and r2 (km), km/s (both positive). */
export function hohmann(r1: number, r2: number, mu = MU): { depart: number; arrive: number } {
  const a = (r1 + r2) / 2;
  const v1 = Math.sqrt(mu * (2 / r1 - 1 / a));
  const v2 = Math.sqrt(mu * (2 / r2 - 1 / a));
  return { depart: Math.abs(v1 - circular(r1, mu)), arrive: Math.abs(circular(r2, mu) - v2) };
}

/** From a circular orbit r, the burn to escape (parabolic speed), km/s. */
export const escapeFrom = (r: number, mu = MU): number => Math.sqrt((2 * mu) / r) - circular(r, mu);

/** From a circular orbit r, the burn that lowers the far side to perihelion rp (km), km/s. */
export function lowerPerihelion(r: number, rp: number, mu = MU): number {
  const a = (r + rp) / 2;
  return circular(r, mu) - Math.sqrt(mu * (2 / r - 1 / a));
}

export interface DeltaVRow {
  /** Horizons ID, or a key for the non-planet rows. */
  id: number | "escape" | "sun" | "parker";
  label: string;
  /** km/s: the departure burn from Earth's orbit. */
  depart: number;
  /** km/s: the burn to match the target's orbit (planets only). */
  arrive?: number;
  note?: string;
}

/**
 * Parker Solar Probe's closest perihelion, 9.86 solar radii (NASA, from 2024-12-24); its first, 35.7 solar radii
 * (2018-11-06), after its first Venus flyby (2018-10-03).
 */
export const PARKER_FINAL_RSUN = 9.86;
export const PARKER_FIRST_RSUN = 35.7;

/** The chart's rows, inner planets first, then escape, Parker's last orbit and the Sun's surface. */
export function deltaVRows(): DeltaVRow[] {
  const r1 = AU_KM;
  const rows: DeltaVRow[] = [];
  for (const id of [199, 299, 499, 599, 699, 799, 899]) {
    const h = hohmann(r1, PLANET_AU[id]! * AU_KM);
    rows.push({ id, label: BODIES[id as 199].name, depart: h.depart, arrive: h.arrive });
  }
  rows.push({ id: "escape", label: "Leave the solar system", depart: escapeFrom(r1) });
  const parker = lowerPerihelion(r1, PARKER_FINAL_RSUN * R_SUN);
  const direct = lowerPerihelion(r1, PARKER_FIRST_RSUN * R_SUN);
  rows.push({
    id: "parker",
    label: "Parker Solar Probe's orbit",
    depart: parker,
    note: `Its first perihelion, ${PARKER_FIRST_RSUN} solar radii in November 2018 after the first of seven Venus flybys, is ${direct.toFixed(1)} km/s from Earth's orbit; the six flybys after it took off another ${(parker - direct).toFixed(1)} km/s for ${PARKER_FINAL_RSUN} solar radii, which no rocket could have given it.`,
  });
  rows.push({ id: "sun", label: "Reach the Sun's surface", depart: lowerPerihelion(r1, R_SUN) });
  return rows;
}
