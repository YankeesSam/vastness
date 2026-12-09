// VN-EXT-026: named stars of the solar neighbourhood (data/neighbours.json): common names with ICRS positions and
// parallaxes from SIMBAD (mostly Gaia DR3; the brightest from the Hipparcos reduction of van Leeuwen 2007, as SIMBAD
// gives them), placed at their distances like the Gaia neighbourhood (sky/gaia.ts) and labelled with them. Several
// (Sirius, Vega, Arcturus, ...) are too bright for Gaia's set, so the scene draws a mark of its own for each.
// Pure: no three.js or DOM.

import raw from "../../data/neighbours.json";
import { besselianYear, offsetDirection, relativePosition, type VisualOrbit } from "./binaries.ts";
import type { CatalogObject } from "./catalog/schema.ts";
import { AU_KM } from "./constants.ts";
import type { Ephemeris, EvalStatus } from "./ephem/ephemeris.ts";
import { eclipticFromEquatorial, equatorialFromEcliptic } from "./frames.ts";
import { PC_KM } from "./sky/gaia.ts";
import { EXO_HOSTS } from "./exoplanets.ts";

/** Light-years per parsec (IAU: 1 pc = 648000/pi AU; 1 ly = Julian year x c). */
export const LY_PC = 3.261_563_777;

export interface Neighbour {
  /** T-144: the scene object's id, stable (9000001.. stars in file order, 9000901.. black holes). */
  readonly id: number;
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
  /** T-144: limb-darkened angular diameter measured by interferometry (JMDC, tools/neighbours), where there is one. */
  readonly diameter?: {
    readonly ldMas: number;
    readonly errMas: number;
    readonly band: string;
    readonly bibcode: string;
  };
  /**
   * T-183: where JMDC has no diameter, the radius a cited paper gives (solar radii, and the paper's ADS bibcode).
   * T-195: with logL, the paper gives no radius: it is from the paper's luminosity (log L/L_sun) and temperature.
   */
  readonly radius?: {
    readonly rsun: number;
    readonly errRsun: number;
    readonly bibcode: string;
    readonly logL?: number;
    readonly errLogL?: number;
  };
  /**
   * T-144: effective temperature, the median of SIMBAD's values published since 2000, and how many (n). T-195: or, for
   * a component SIMBAD has no entry for, its paper's value and uncertainty (errK, bibcode).
   */
  readonly teff?: { readonly k: number; readonly n?: number; readonly errK?: number; readonly bibcode?: string };
  /**
   * T-181: a companion of another entry (its id): put at that star's distance. With `orbit` (ORB6 elements,
   * src/core/binaries.ts) it is placed about its primary at the date shown; without, at its own catalogue position.
   */
  readonly primary?: number;
  readonly orbit?: VisualOrbit & {
    readonly wds: string;
    readonly pair: string;
    /** ORB6's grade; absent for a paper's orbit. */
    readonly grade?: number;
    readonly ref: string;
    /** T-195: a paper's orbit (ADS bibcode) where ORB6's is incomplete (Epsilon Indi Ba,Bb: no node). */
    readonly bibcode?: string;
  };
  /** T-108: a star-field exoplanet host (src/core/exoplanets.ts): distance and temperature from the NASA Exoplanet Archive. */
  readonly exoHost?: true;
}

/** In data/neighbours.json's order (T-184: companions after the stars). */
const NEIGHBOURS_IN_ORDER: readonly Neighbour[] = raw.stars as Neighbour[];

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

// T-144 (VN-EXT-032): the stars (and Gaia BH1) as objects of their own: selectable, searchable, flown to, with their
// published size and temperature.

/** IAU 2015 Resolution B3 nominal solar radius (km) and effective temperature (K). */
const R_SUN_KM = 695_700;
const T_SUN_K = 5772;

/** Ids of the neighbour objects lie in [NEIGHBOUR_ID_MIN, NEIGHBOUR_ID_MAX]. */
export const NEIGHBOUR_ID_MIN = 9_000_000;
export const NEIGHBOUR_ID_MAX = 9_000_999;

export const isNeighbourId = (id: number): boolean => id >= NEIGHBOUR_ID_MIN && id <= NEIGHBOUR_ID_MAX;

// T-108: and the star-field exoplanet hosts (src/core/exoplanets.ts)
const BY_ID: ReadonlyMap<number, Neighbour> = new Map(
  [...NEIGHBOURS, ...BLACK_HOLES, ...EXO_HOSTS].map((s) => [s.id, s]),
);

export const neighbourById = (id: number): Neighbour | undefined => BY_ID.get(id);

export const isBlackHole = (s: Neighbour): boolean => BLACK_HOLES.includes(s);

/**
 * Radius, km: half the angular diameter at the star's distance (theta / (2 parallax) is the radius in AU); else the
 * radius a cited paper gives (T-183); or null.
 */
export function neighbourRadiusKm(s: Neighbour): number | null {
  if (s.diameter) return (s.diameter.ldMas / (2 * s.plxMas)) * AU_KM;
  return s.radius ? s.radius.rsun * R_SUN_KM : null;
}

/** Luminosity in solar units from radius and temperature (L = R^2 T^4 in IAU nominal solar units); or null. */
export function neighbourLuminosity(s: Neighbour): number | null {
  const r = neighbourRadiusKm(s);
  if (r === null || !s.teff) return null;
  return (r / R_SUN_KM) ** 2 * (s.teff.k / T_SUN_K) ** 4;
}

/** "4.25 ly (1.30 pc)". */
export const neighbourDistance = distance;

const SIMBAD_URL = "https://simbad.cds.unistra.fr/simbad/sim-id?Ident=";
const ADS_URL = "https://ui.adsabs.harvard.edu/abs/";

/**
 * SIMBAD's page for the star, and the papers its diameter (or radius), temperature (T-195, where not SIMBAD's) and
 * orbit (T-195, where not ORB6's) come from (ADS), as catalog sources.
 */
function sources(s: Neighbour): CatalogObject["sources"] {
  const out = [{ title: `SIMBAD: ${s.simbad.replace(/\s+/g, " ")}`, url: SIMBAD_URL + encodeURIComponent(s.simbad) }];
  // each paper once, with what it gives: "Radius and temperature: 2015ApJ...807...26T"
  const papers = new Map<string, string[]>();
  const add = (what: string, bibcode: string | undefined) => {
    if (bibcode) papers.set(bibcode, [...(papers.get(bibcode) ?? []), what]);
  };
  add("angular diameter", s.diameter?.bibcode);
  if (!s.diameter) add("radius", s.radius?.bibcode);
  add("temperature", s.teff?.bibcode);
  add("orbit", s.orbit?.bibcode);
  for (const [bibcode, what] of papers) {
    const list = what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1)!}` : what[0]!;
    const title = `${list[0]!.toUpperCase()}${list.slice(1)}: ${bibcode}`;
    out.push({ title, url: ADS_URL + encodeURIComponent(bibcode) });
  }
  return out;
}

/**
 * The stars and black holes as catalog objects (type "neighbour", around the Sun), for search, the object list, links
 * and the info panel. Built here rather than written in data/catalog.json: their facts live in data/neighbours.json.
 */
export function neighbourObjects(): CatalogObject[] {
  return [...NEIGHBOURS, ...BLACK_HOLES].map((s) => ({
    id: s.id,
    name: s.name,
    aliases: [s.simbad.replace(/\s+/g, " ")],
    type: "neighbour" as const,
    parent: 10,
    summary: isBlackHole(s) ? blackHoleLabel(s) : neighbourLabel(s),
    goals: [],
    sources: sources(s),
    colour: isBlackHole(s) ? "#cda0ff" : "#ffe2a0",
    // brighter (as seen from Earth) first; never above the planets and spacecraft
    priority: Math.max(0, Math.min(30, Math.round(10 - (s.vmag ?? 20)))),
  }));
}

/**
 * T-182: where a star is at a time (TDB seconds since J2000), km from the Sun, ecliptic J2000. A companion with an orbit
 * is at its primary's catalogue direction moved by the ORB6 position angle and separation for the date (the primary's
 * own motion about the pair's centre of mass is left out), at the primary's distance; every other star is fixed.
 */
export function neighbourPositionAt(s: Neighbour, tdb: number, out: Float64Array): Float64Array {
  const p = s.orbit && s.primary !== undefined ? BY_ID.get(s.primary) : undefined;
  if (!s.orbit || !p) return neighbourPosition(s, out);
  const rel = relativePosition(s.orbit, besselianYear(tdb));
  const dir = offsetDirection(p.raDeg, p.decDeg, rel.northArcsec, rel.eastArcsec);
  return neighbourPosition({ ...p, raDeg: dir.raDeg, decDeg: dir.decDeg }, out);
}

export interface Companion {
  readonly star: Neighbour;
  /** Position angle (degrees, north through east, equinox 2000) and separation (arcsec) from the star asked about. */
  readonly thetaDeg: number;
  readonly rhoArcsec: number;
  /** The separation across the line of sight, au, at the system's distance. */
  readonly au: number;
  /** The ORB6 orbit the pair's geometry comes from, where one does. */
  readonly orbit?: Neighbour["orbit"];
}

const companionA = new Float64Array(3);
const companionB = new Float64Array(3);

/**
 * T-184 (VN-EXT-032): the other members of a star's system (its primary, the primary's other companions, or its own
 * companions), each where it is at the time from this star: by the ORB6 orbit where the pair has one, else from the
 * catalogue positions. In data order.
 */
export function companionsOf(s: Neighbour, tdb: number): Companion[] {
  // T-195: up to two levels (Epsilon Indi Bb about Ba, a companion of A): every star under the same top primary
  const top = (m: Neighbour): number => {
    const p = m.primary === undefined ? undefined : BY_ID.get(m.primary);
    return p ? (p.primary ?? p.id) : m.id;
  };
  const root = top(s);
  const members = NEIGHBOURS_IN_ORDER.filter((m) => m.id !== s.id && top(m) === root);
  const dir = (m: Neighbour, out: Float64Array): [number, number] => {
    const e = equatorialFromEcliptic(neighbourPositionAt(m, tdb, out));
    return [Math.atan2(e[1]!, e[0]!), Math.asin(e[2]! / Math.hypot(e[0]!, e[1]!, e[2]!))];
  };
  const [a1, d1] = dir(s, companionA);
  return members.map((m) => {
    const [a2, d2] = dir(m, companionB);
    const th = Math.atan2(
      Math.sin(a2 - a1) * Math.cos(d2),
      Math.cos(d1) * Math.sin(d2) - Math.sin(d1) * Math.cos(d2) * Math.cos(a2 - a1),
    );
    // haversine: exact for the small angles here
    const h = Math.sin((d2 - d1) / 2) ** 2 + Math.cos(d1) * Math.cos(d2) * Math.sin((a2 - a1) / 2) ** 2;
    const rho = ((2 * Math.asin(Math.sqrt(h)) * 180) / Math.PI) * 3600;
    const theta = (th * 180) / Math.PI;
    const orbit = m.orbit && m.primary === s.id ? m.orbit : s.orbit && s.primary === m.id ? s.orbit : undefined;
    return {
      star: m,
      thetaDeg: theta < 0 ? theta + 360 : theta,
      rhoArcsec: rho,
      au: (rho * 1000) / s.plxMas,
      ...(orbit ? { orbit } : {}),
    };
  });
}

const SUN = 10;
const sunState = new Float64Array(6);
const orbitScratch = new Float64Array(3);

/**
 * The ephemeris with the neighbour stars added: each fixed at its catalogue distance and direction from the Sun
 * (proper motion is not applied; a few arcseconds a year at most), moving with the Sun; companions with an orbit move
 * about their primaries (T-182, neighbourPositionAt). Asking for a star loads the
 * Sun. Everything else passes through unchanged.
 */
export function withNeighbours(eph: Ephemeris): Ephemeris {
  const at = new Map([...BY_ID.values()].map((s) => [s.id, neighbourPosition(s, new Float64Array(3))]));
  // T-182: companions that move along their orbits
  const moving = new Map([...BY_ID.values()].filter((s) => s.orbit).map((s) => [s.id, s]));
  const place = (id: number, t: number): Float64Array | undefined => {
    const m = moving.get(id);
    return m ? neighbourPositionAt(m, t, orbitScratch) : at.get(id);
  };
  const ids = [...eph.ids, ...at.keys()].sort((a, b) => a - b);
  const baseIds = (list: readonly number[] | undefined): readonly number[] | undefined => {
    if (!list) return undefined;
    const out = list.filter((id) => !at.has(id));
    if (out.length < list.length && !out.includes(SUN)) out.push(SUN);
    return out;
  };
  const rel = (p: Float64Array, out: Float64Array, o: number): EvalStatus => {
    out[o] = p[0]!;
    out[o + 1] = p[1]!;
    out[o + 2] = p[2]!;
    out[o + 3] = out[o + 4] = out[o + 5] = 0;
    return "ok";
  };
  const compose = (p: Float64Array, t: number, out: Float64Array, o: number, peek: boolean): EvalStatus => {
    const st = peek ? eph.peek(SUN, t, sunState) : eph.state(SUN, t, sunState);
    if (st !== "ok") return st;
    for (let k = 0; k < 6; k++) out[o + k] = sunState[k]! + (k < 3 ? p[k]! : 0);
    return "ok";
  };
  return {
    ids,
    has: (id) => at.has(id) || eph.has(id),
    name: (id) => BY_ID.get(id)?.name ?? eph.name(id),
    center: (id) => (at.has(id) ? SUN : eph.center(id)),
    coverage: (id) => (at.has(id) ? eph.coverage(SUN) : eph.coverage(id)),
    chunksAt: (t, list) => eph.chunksAt(t, baseIds(list)),
    load: (t, list) => eph.load(t, baseIds(list)),
    relativeState(id, t, out, o = 0) {
      const p = place(id, t);
      return p ? rel(p, out, o) : eph.relativeState(id, t, out, o);
    },
    state(id, t, out, o = 0) {
      const p = place(id, t);
      return p ? compose(p, t, out, o, false) : eph.state(id, t, out, o);
    },
    peek(id, t, out, o = 0) {
      const p = place(id, t);
      return p ? compose(p, t, out, o, true) : eph.peek(id, t, out, o);
    },
    illustrativeEdge: (id, t) => (at.has(id) ? undefined : eph.illustrativeEdge(id, t)),
    illustrative: (id, t, out, o = 0) => (at.has(id) ? "outside" : eph.illustrative(id, t, out, o)),
  };
}

/**
 * VN-EXT-032: linear limb-darkening coefficient for the star spheres: one value, near the Sun's in visible light (the
 * disc's edge about 40 percent as bright as its centre); cooler stars darken more and hotter ones less, which this
 * illustration leaves out.
 */
export const LIMB_U = 0.6;

/** Surface brightness relative to the disc centre at mu = cos(angle between the normal and the line of sight). */
export function limbDarkening(mu: number, u = LIMB_U): number {
  const m = mu < 0 ? 0 : mu > 1 ? 1 : mu;
  return 1 - u * (1 - m);
}
