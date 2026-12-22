// T-271 (VN-EXT-038): an exoplanet system to scale. For a host star with known planets (src/core/exoplanets.ts, the
// NASA Exoplanet Archive's semi-major axes), its planets' orbits, its habitable zone (src/core/habitable.ts, where the
// star has a luminosity) and, beside it at the same scale, the solar system's planets out to just past the system's
// size, for comparison. The archive gives no orbit orientation for most planets (radial velocity sees no node, transit
// no node either), so orbits are drawn as circles of radius a in a plane parallel to the ecliptic, the comparison
// beside the host along the ecliptic's x axis. Pure: no three.js or DOM.

import { AU_KM } from "./constants.ts";
import { hostZone, type HabitableZone } from "./habitable.ts";
import { planetsOf } from "./exoplanets.ts";
import type { Neighbour } from "./neighbours.ts";

export interface SystemOrbit {
  readonly name: string;
  /** Semi-major axis, AU. */
  readonly aAu: number;
}

/**
 * The planets' semi-major axes, AU: Standish (1992), Keplerian elements for 1800-2050 (J2000 mean), as tabulated in
 * JPL's "Approximate Positions of the Planets" (ssd.jpl.nasa.gov/planets/approx_pos.html).
 */
export const SOLAR_ORBITS: readonly SystemOrbit[] = [
  { name: "Mercury", aAu: 0.38709927 },
  { name: "Venus", aAu: 0.72333566 },
  { name: "Earth", aAu: 1.00000261 },
  { name: "Mars", aAu: 1.52371034 },
  { name: "Jupiter", aAu: 5.202887 },
  { name: "Saturn", aAu: 9.53667594 },
  { name: "Uranus", aAu: 19.18916464 },
  { name: "Neptune", aAu: 30.06992276 },
];

/** The inner solar system (Mercury to Mars) is always shown beside a system. */
const INNER = 4;

export interface ExoSystem {
  /** The archive's name for the host. */
  readonly host: string;
  /** The planets with a semi-major axis, innermost first. */
  readonly orbits: readonly SystemOrbit[];
  /** The host's conservative habitable zone; null without a luminosity. */
  readonly zone: HabitableZone | null;
  /** The system's radius, AU: its widest orbit or the zone's outer edge. */
  readonly extentAu: number;
  /** The solar system's orbits drawn beside: Mercury to Mars, and further out until one is wider than the system. */
  readonly compare: readonly SystemOrbit[];
  /** From the host to the comparison's centre, along the ecliptic x axis, AU: the two do not overlap. */
  readonly offsetAu: number;
}

/** Gap between the system and the comparison, as a share of their summed radii. */
const GAP = 0.25;

/** The system of a host star; null for a star without planets of known semi-major axis. */
export function exoSystem(s: Neighbour): ExoSystem | null {
  const p = planetsOf(s.id);
  if (!p) return null;
  const orbits = p.planets
    .filter((x) => x.aAu !== null && x.aAu > 0)
    .map((x) => ({ name: x.name, aAu: x.aAu! }))
    .sort((a, b) => a.aAu - b.aAu);
  if (orbits.length === 0) return null;
  const zone = hostZone(s);
  const extentAu = Math.max(orbits[orbits.length - 1]!.aAu, zone?.outerAu ?? 0);
  let n = INNER;
  while (n < SOLAR_ORBITS.length && SOLAR_ORBITS[n - 1]!.aAu < extentAu) n++;
  const compare = SOLAR_ORBITS.slice(0, n);
  const compareAu = compare[compare.length - 1]!.aAu;
  return { host: p.host, orbits, zone, extentAu, compare, offsetAu: (1 + GAP) * (extentAu + compareAu) };
}

/** Camera distance that frames the system itself, km (its circle fills about two thirds of a 50 degree view). */
export const systemDistanceKm = (x: ExoSystem): number => 3.2 * x.extentAu * AU_KM;

/** "TRAPPIST-1 e · 0.0293 AU". */
export const orbitLabel = (o: SystemOrbit): string =>
  `${o.name} · ${o.aAu < 0.1 ? o.aAu.toPrecision(3) : o.aAu.toFixed(2)} AU`;
