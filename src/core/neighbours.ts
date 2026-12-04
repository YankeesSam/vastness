// VN-EXT-026: named stars of the solar neighbourhood (data/neighbours.json): common names with ICRS positions and
// parallaxes from SIMBAD (mostly Gaia DR3; the brightest from the Hipparcos reduction of van Leeuwen 2007, as SIMBAD
// gives them), placed at their distances like the Gaia neighbourhood (sky/gaia.ts) and labelled with them. Several
// (Sirius, Vega, Arcturus, ...) are too bright for Gaia's set, so the scene draws a mark of its own for each.
// Pure: no three.js or DOM.

import raw from "../../data/neighbours.json";
import type { CatalogObject } from "./catalog/schema.ts";
import { AU_KM } from "./constants.ts";
import type { Ephemeris, EvalStatus } from "./ephem/ephemeris.ts";
import { eclipticFromEquatorial } from "./frames.ts";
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
  /** T-144: effective temperature, the median of SIMBAD's values published since 2000, and how many. */
  readonly teff?: { readonly k: number; readonly n: number };
  /** T-108: a star-field exoplanet host (src/core/exoplanets.ts): distance and temperature from the NASA Exoplanet Archive. */
  readonly exoHost?: true;
}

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

/** Radius, km: half the angular diameter at the star's distance (theta / (2 parallax) is the radius in AU); or null. */
export function neighbourRadiusKm(s: Neighbour): number | null {
  return s.diameter ? (s.diameter.ldMas / (2 * s.plxMas)) * AU_KM : null;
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

/** SIMBAD's page for the star, and the paper its diameter comes from (ADS), as catalog sources. */
function sources(s: Neighbour): CatalogObject["sources"] {
  const out = [{ title: `SIMBAD: ${s.simbad.replace(/\s+/g, " ")}`, url: SIMBAD_URL + encodeURIComponent(s.simbad) }];
  if (s.diameter)
    out.push({
      title: `Angular diameter: ${s.diameter.bibcode}`,
      url: ADS_URL + encodeURIComponent(s.diameter.bibcode),
    });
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

const SUN = 10;
const sunState = new Float64Array(6);

/**
 * The ephemeris with the neighbour stars added: each fixed at its catalogue distance and direction from the Sun
 * (proper motion is not applied; a few arcseconds a year at most), moving with the Sun. Asking for a star loads the
 * Sun. Everything else passes through unchanged.
 */
export function withNeighbours(eph: Ephemeris): Ephemeris {
  const at = new Map([...BY_ID.values()].map((s) => [s.id, neighbourPosition(s, new Float64Array(3))]));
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
      const p = at.get(id);
      return p ? rel(p, out, o) : eph.relativeState(id, t, out, o);
    },
    state(id, t, out, o = 0) {
      const p = at.get(id);
      return p ? compose(p, t, out, o, false) : eph.state(id, t, out, o);
    },
    peek(id, t, out, o = 0) {
      const p = at.get(id);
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
