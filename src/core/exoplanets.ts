// T-108 (VN-EXT-014): known exoplanets and their host stars, from the NASA Exoplanet Archive (pscomppars, built by
// tools/exoplanets into data/exoplanets.json): the planets of the named neighbour stars (Proxima Centauri, Epsilon
// Eridani, ...) and the hosts in the star field (Bright Star Catalogue, V 6.5 and brighter), which become star objects
// of their own (ids 9,100,000 + HR number): selectable, searchable and placed at the archive's distance. Pure: no
// three.js or DOM.

import raw from "../../data/exoplanets.json";
import type { CatalogObject } from "./catalog/schema.ts";
import type { Neighbour } from "./neighbours.ts";

export interface Planet {
  readonly name: string;
  readonly periodDays: number | null;
  /** Semi-major axis, AU (T-271). */
  readonly aAu: number | null;
  /** Orbital eccentricity (T-271). */
  readonly ecc: number | null;
  readonly radiusEarth: number | null;
  readonly massEarth: number | null;
  /** What massEarth is: a mass, a minimum mass (M sin i, from radial velocity), or estimated from the radius. */
  readonly massKind: "mass" | "msini" | "estimate" | null;
  readonly year: number;
  readonly method: string;
}

interface HostRecord {
  id: number;
  hr: number;
  name: string;
  hd: string | null;
  hip: string | null;
  raDeg: number;
  decDeg: number;
  distPc: number;
  vmag: number | null;
  spType: string | null;
  teffK: number | null;
  planets: Planet[];
}

interface File {
  source: string;
  retrieved: string;
  neighbours: Record<string, { host: string; planets: Planet[] }>;
  hosts: HostRecord[];
}

const DATA = raw as unknown as File;

/** When the archive was asked (UTC date). */
export const EXOPLANETS_RETRIEVED = DATA.retrieved;

/** Ids of the star-field hosts lie in [EXOHOST_ID_MIN, EXOHOST_ID_MAX] (9,100,000 + HR number). */
export const EXOHOST_ID_MIN = 9_100_000;
export const EXOHOST_ID_MAX = 9_109_999;
export const isExoHostId = (id: number): boolean => id >= EXOHOST_ID_MIN && id <= EXOHOST_ID_MAX;

/** The star-field hosts as neighbour-like stars (placed by withNeighbours), in HR order. */
export const EXO_HOSTS: readonly Neighbour[] = DATA.hosts.map((h) => ({
  id: h.id,
  name: h.name,
  simbad: h.hd ?? h.hip ?? h.name,
  raDeg: h.raDeg,
  decDeg: h.decDeg,
  plxMas: 1000 / h.distPc,
  spType: h.spType ?? "unknown",
  ...(h.vmag !== null ? { vmag: h.vmag } : {}),
  ...(h.teffK !== null ? { teff: { k: h.teffK, n: 1 } } : {}),
  exoHost: true,
}));

const PLANETS = new Map<number, { host: string; planets: readonly Planet[] }>([
  ...Object.entries(DATA.neighbours).map(([id, v]) => [Number(id), v] as const),
  ...DATA.hosts.map((h) => [h.id, { host: h.name, planets: h.planets }] as const),
]);

/** The planets of a star (a named neighbour or a star-field host) and the archive's name for it; or undefined. */
export const planetsOf = (id: number): { host: string; planets: readonly Planet[] } | undefined => PLANETS.get(id);

/** Every star with planets, by id. */
export const hostIds = (): number[] => [...PLANETS.keys()].sort((a, b) => a - b);

const ARCHIVE_URL = "https://exoplanetarchive.ipac.caltech.edu/overview/";

/** The Exoplanet Archive's overview page of a host. */
export const archiveUrl = (host: string): string => ARCHIVE_URL + encodeURIComponent(host);

const SIG3 = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

/** "4.23 days", "11.9 years". */
export function periodText(days: number | null): string | null {
  if (days === null) return null;
  return days < 1000 ? `${SIG3.format(days)} days` : `${SIG3.format(days / 365.25)} years`;
}

/**
 * Size or mass, as measured: the radius where a transit measured it, else the mass as the archive gives it (a minimum
 * mass, M sin i, says "at least"); a mass estimated from a radius, or a radius from a mass, is not shown. Earth units
 * under 30, Jupiter units (11.21 Earth radii, 317.8 Earth masses) above.
 */
export function sizeText(p: Planet): string | null {
  if (p.method === "Transit" && p.radiusEarth !== null) return earthOrJupiter(p.radiusEarth, "radius");
  if (p.massEarth === null || p.massKind === "estimate" || p.massKind === null) return null;
  const m = earthOrJupiter(p.massEarth, "mass");
  return p.massKind === "msini" ? `at least ${m}` : m;
}

function earthOrJupiter(v: number, what: "radius" | "mass"): string {
  const jup = what === "radius" ? 11.21 : 317.8;
  const unit = what === "radius" ? ["Earth radii", "Jupiter radii"] : ["Earth masses", "Jupiter masses"];
  return v < 30 ? `${SIG3.format(v)} ${unit[0]}` : `${SIG3.format(v / jup)} ${unit[1]}`;
}

/** "Found 1995 by radial velocity". */
export const discoveryText = (p: Planet): string => `Found ${p.year} by ${p.method.toLowerCase()}`;

/** "51 Peg · 1 planet". */
export const exoHostLabel = (s: Neighbour): string => {
  const n = planetsOf(s.id)?.planets.length ?? 0;
  return `${s.name} · ${n} planet${n === 1 ? "" : "s"}`;
};

/** The star-field hosts as catalog objects (type "neighbour", around the Sun), for search, links and the info panel. */
export function exoHostObjects(): CatalogObject[] {
  return EXO_HOSTS.map((s) => {
    const h = DATA.hosts.find((x) => x.id === s.id)!;
    const aliases = [h.hd, h.hip, `HR ${h.hr}`].filter((x): x is string => x !== null && x !== s.name);
    return {
      id: s.id,
      name: s.name,
      aliases,
      type: "neighbour" as const,
      parent: 10,
      summary: `${exoHostLabel(s)} (NASA Exoplanet Archive)`,
      goals: [],
      sources: [{ title: `NASA Exoplanet Archive: ${h.name}`, url: archiveUrl(h.name) }],
      colour: "#8fe3d0",
      priority: 0,
    };
  });
}
