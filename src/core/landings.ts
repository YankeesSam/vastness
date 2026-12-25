import raw from "../../data/landings.json";
import catalog from "../../data/catalog.json";
import shapes from "../../data/shapes.json";
import { isSafeUrl, type CatalogObject } from "./catalog/schema";
import { BODIES } from "./constants";
import type { Ephemeris, EvalStatus, ManifestChunk } from "./ephem/ephemeris";
import { bodyToEcliptic, ROTATING_BODIES } from "./rotation";
import { parseUtc } from "./time/scales";

// VN-EXT-029: landing sites on the Moon, Mars, Venus, Titan and the small bodies from data/landings.json (published coordinates, one
// source per site, planetocentric latitude and east longitude). Each site is fixed in its body's frame (the IAU
// rotation model, src/core/rotation.ts, VN-SCN-009) at the body's mean radius, or on a shaped body at the shape's
// radius under it (T-189), so it turns with the body; it is
// added to the ephemeris as an object centred on its body from the landing date, and to the catalog as a "landing"
// object, so picking, fly-to, search and the info panel treat it like any other. Pure; no allocation per call.

export type LandingStatus = "operating" | "ended" | "failed" | "unclear";
export const LANDING_STATUSES: readonly LandingStatus[] = ["operating", "ended", "failed", "unclear"];
/** T-191: "sampler", a touch-and-go sample collection on a small body (Hayabusa, Hayabusa2, OSIRIS-REx). */
export type LandingKind = "crewed" | "lander" | "rover" | "probe" | "sampler";
const KINDS: readonly LandingKind[] = ["crewed", "lander", "rover", "probe", "sampler"];

export interface LandingSite {
  id: number;
  name: string;
  aliases: string[];
  /** Horizons ID of the body landed on. */
  body: number;
  /** Planetocentric latitude and east longitude, degrees (longitude -180..180). */
  lat: number;
  lon: number;
  /** Landing date, UTC, YYYY-MM-DD. */
  date: string;
  agency: string;
  kind: LandingKind;
  status: LandingStatus;
  status_note?: string;
  /** The frame the coordinates are given in, as published. */
  frame: string;
  /** How well the point is known, where it is worse than the source's own precision suggests. */
  uncertainty?: string;
  source: { title: string; url: string };
  /** One or two sentences, our own words. */
  note: string;
}

/** Landing sites take IDs from here up (below the neighbour stars at 9,000,000). */
export const LANDING_ID_MIN = 8_000_000;
const LANDING_ID_MAX = 8_999_999;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (s: unknown): s is string => typeof s === "string" && s.trim().length > 0;

/** Checks the parsed landings file; throws one error listing every problem. */
export function validateLandings(json: unknown): LandingSite[] {
  const errs: string[] = [];
  const sites = (json as { sites?: unknown })?.sites;
  if (!Array.isArray(sites)) throw new Error("landings: expected { sites: [...] }");
  const ids = new Set<number>();
  (sites as Record<string, unknown>[]).forEach((s, i) => {
    const bad = (m: string) => errs.push(`sites[${i}]${str(s?.name) ? ` (${s.name})` : ""}: ${m}`);
    if (!Number.isInteger(s.id) || (s.id as number) < LANDING_ID_MIN || (s.id as number) > LANDING_ID_MAX)
      bad(`id must be an integer in ${LANDING_ID_MIN}..${LANDING_ID_MAX}`);
    else if (ids.has(s.id as number)) bad(`duplicate id ${String(s.id)}`);
    else ids.add(s.id as number);
    if (!str(s.name)) bad("name missing");
    if (!Array.isArray(s.aliases) || !s.aliases.every(str)) bad("aliases must be a list of names");
    if (!(typeof s.lat === "number" && Math.abs(s.lat) <= 90)) bad("lat must be -90..90");
    if (!(typeof s.lon === "number" && s.lon >= -180 && s.lon <= 180)) bad("lon must be -180..180 (east)");
    if (!(typeof s.date === "string" && DATE.test(s.date) && !Number.isNaN(Date.parse(s.date))))
      bad("date must be YYYY-MM-DD");
    if (!str(s.agency)) bad("agency missing");
    if (!KINDS.includes(s.kind as LandingKind)) bad(`kind must be one of ${KINDS.join(", ")}`);
    const src = s.source as Record<string, unknown> | undefined;
    if (!str(src?.title)) bad("source.title missing");
    if (!isSafeUrl(src?.url)) bad("source.url must be an https URL");
    if (!LANDING_STATUSES.includes(s.status as LandingStatus)) bad(`status must be ${LANDING_STATUSES.join(", ")}`);
    if (s.status === "unclear" && !str(s.status_note)) bad("an unclear status needs a status_note");
    if (!str(s.frame)) bad("frame missing");
    if (!str(s.note)) bad("note missing");
    if (!ROTATING_BODIES.includes(s.body as number)) bad(`body ${String(s.body)} has no rotation model`);
  });
  if (errs.length) throw new Error(`landings: ${errs.length} problem(s)\n  ${errs.join("\n  ")}`);
  return sites as LandingSite[];
}

export const LANDINGS: readonly LandingSite[] = validateLandings(raw);
const BY_ID = new Map(LANDINGS.map((s) => [s.id, s]));

export function landingById(id: number): LandingSite | undefined {
  return BY_ID.get(id);
}

export const isLandingId = (id: number): boolean => BY_ID.has(id);

/** Mean radius of a landing body, km: the body table, else the catalog's (Titan). */
export function bodyRadiusKm(body: number): number {
  const b = (BODIES as Record<number, { radiusKm: number } | undefined>)[body];
  if (b) return b.radiusKm;
  const o = catalog.objects.find((c) => c.id === body) as { radius_km?: number } | undefined;
  return o?.radius_km ?? 0;
}

/**
 * T-189: the distance of a site from its body's centre, km: on a body with a measured shape (data/shapes.json) the
 * shipped mesh's radius under the site, measured by tools/shapes, so it sits on the surface drawn; else the mean radius.
 */
export function siteRadiusKm(site: LandingSite): number {
  const e = (shapes.bodies as Record<string, { sitesKm?: Record<string, number> }>)[String(site.body)];
  return e?.sitesKm?.[String(site.id)] ?? bodyRadiusKm(site.body);
}

const RADIUS = new Map(LANDINGS.map((s) => [s.id, siteRadiusKm(s)]));
const DEG = Math.PI / 180;
const axes = new Float64Array(9);

/**
 * The site's offset from its body's centre at TDB time t, ecliptic J2000 km, into out[o..o+2]: the body-fixed point
 * at the mean radius turned by the body's rotation model. False when the body has no model.
 */
export function surfaceOffset(site: LandingSite, t: number, out: Float64Array, o = 0): boolean {
  if (!bodyToEcliptic(site.body, t, axes)) return false;
  const r = RADIUS.get(site.id) ?? bodyRadiusKm(site.body);
  const lat = site.lat * DEG;
  const lon = site.lon * DEG;
  const x = r * Math.cos(lat) * Math.cos(lon);
  const y = r * Math.cos(lat) * Math.sin(lon);
  const z = r * Math.sin(lat);
  for (let k = 0; k < 3; k++) out[o + k] = axes[3 * k]! * x + axes[3 * k + 1]! * y + axes[3 * k + 2]! * z;
  return true;
}

/** "4.5895° S, 137.4417° E": the published figures, with hemisphere letters. */
export function latLonText(lat: number, lon: number): string {
  return `${Math.abs(lat)}° ${lat < 0 ? "S" : "N"}, ${Math.abs(lon)}° ${lon < 0 ? "W" : "E"}`;
}

/** Landing markers are shown while the camera is within this many body radii, or when selected. */
export const LANDING_NEAR_RADII = 30;

export function landingShown(cameraToBodyKm: number, bodyRadius: number, selected: boolean): boolean {
  return selected || cameraToBodyKm <= LANDING_NEAR_RADII * bodyRadius;
}

/**
 * True when the surface point at p (index o) on the body centred at c (index oc) faces the camera at cam: the camera
 * is above the point's horizon. A site on the far side is hidden by its body.
 */
export function facesCamera(p: Float64Array, o: number, c: Float64Array, oc: number, cam: Float64Array): boolean {
  let dot = 0;
  for (let k = 0; k < 3; k++) dot += (p[o + k]! - c[oc + k]!) * (cam[k]! - p[o + k]!);
  return dot > 0;
}

/**
 * D-061: the factor to scale a surface point's camera-relative position by before its marker is drawn. A marker is a
 * flat disc some pixels wide at one depth, so at the point's own depth the nearer ground beside it cuts into the disc.
 * Scaled, it stays on the same pixel at the depth of the body's nearest point, clear of its own body and still behind
 * whatever else is in front. `pointKm` and `bodyKm` are the camera's distances to the point and to the body's centre.
 * A far-side point is not hidden by its body any more: test facesCamera first.
 */
export function groundMarkerPull(pointKm: number, bodyKm: number, bodyRadius: number): number {
  const nearest = bodyKm - bodyRadius;
  return nearest > 0 && nearest < pointKm ? nearest / pointKm : 1;
}

const KIND_TEXT: Record<LandingKind, string> = {
  crewed: "crewed landing",
  lander: "lander",
  rover: "lander with a rover",
  probe: "probe",
  sampler: "sample-collection touchdown",
};
const BODY_NAME: Record<number, string> = { 301: "the Moon", 499: "Mars", 299: "Venus", 606: "Titan" };

export function landingKindText(s: LandingSite): string {
  return KIND_TEXT[s.kind];
}

export function bodyName(body: number): string {
  return BODY_NAME[body] ?? catalog.objects.find((o) => o.id === body)?.name ?? String(body);
}

/** The landing sites as catalog objects (type "landing", parent the body). */
export function landingObjects(): CatalogObject[] {
  return LANDINGS.map((s) => ({
    id: s.id,
    name: s.name,
    aliases: s.aliases,
    type: "landing" as const,
    parent: s.body,
    agency: s.agency,
    summary: s.note,
    goals: [],
    sources: [s.source],
    colour: s.status === "operating" ? "#7dffa8" : s.status === "failed" ? "#ff8f7d" : "#e8d9b0",
    priority: s.status === "operating" ? 22 : 12,
  }));
}

/** TDB seconds of 0h UTC on the landing date. */
export function landingTdb(s: LandingSite): number {
  return parseUtc(`${s.date}T00:00:00`);
}

const body = new Float64Array(6);
const ahead = new Float64Array(3);

/**
 * The ephemeris with the landing sites added as objects centred on their bodies, from the landing date on. Asking for
 * a site loads its body. The velocity includes the surface's spin. Everything else passes through unchanged.
 */
export function withLandings(eph: Ephemeris): Ephemeris {
  const start = new Map(LANDINGS.map((s) => [s.id, landingTdb(s)]));
  // from the landing to the end of the body's own coverage
  const coverage = (s: LandingSite) => ({ start: start.get(s.id)!, end: eph.coverage(s.body)?.end ?? Infinity });
  const ids = [...eph.ids, ...BY_ID.keys()].sort((a, b) => a - b);
  const baseIds = (list: readonly number[] | undefined): readonly number[] | undefined => {
    if (!list) return undefined;
    const out = list.filter((id) => !BY_ID.has(id));
    for (const id of list) {
      const s = BY_ID.get(id);
      if (s && !out.includes(s.body)) out.push(s.body);
    }
    return out;
  };
  const rel = (s: LandingSite, t: number, out: Float64Array, o: number): EvalStatus => {
    if (t < start.get(s.id)! || !surfaceOffset(s, t, out, o)) return "outside";
    surfaceOffset(s, t + 1, ahead);
    for (let k = 0; k < 3; k++) out[o + 3 + k] = ahead[k]! - out[o + k]!;
    return "ok";
  };
  const compose = (s: LandingSite, t: number, out: Float64Array, o: number, peek: boolean): EvalStatus => {
    const st = rel(s, t, out, o);
    if (st !== "ok") return st;
    const b = peek ? eph.peek(s.body, t, body) : eph.state(s.body, t, body);
    if (b !== "ok") return b;
    for (let k = 0; k < 6; k++) out[o + k] = out[o + k]! + body[k]!;
    return "ok";
  };
  return {
    ids,
    has: (id) => BY_ID.has(id) || eph.has(id),
    name: (id) => BY_ID.get(id)?.name ?? eph.name(id),
    center: (id) => BY_ID.get(id)?.body ?? eph.center(id),
    coverage: (id) => {
      const s = BY_ID.get(id);
      return s ? coverage(s) : eph.coverage(id);
    },
    chunksAt: (t, list): ManifestChunk[] => eph.chunksAt(t, baseIds(list)),
    load: (t, list) => eph.load(t, baseIds(list)),
    relativeState(id, t, out, o = 0) {
      const s = BY_ID.get(id);
      return s ? rel(s, t, out, o) : eph.relativeState(id, t, out, o);
    },
    state(id, t, out, o = 0) {
      const s = BY_ID.get(id);
      return s ? compose(s, t, out, o, false) : eph.state(id, t, out, o);
    },
    peek(id, t, out, o = 0) {
      const s = BY_ID.get(id);
      return s ? compose(s, t, out, o, true) : eph.peek(id, t, out, o);
    },
    illustrativeEdge: (id, t) => (BY_ID.has(id) ? undefined : eph.illustrativeEdge(id, t)),
    illustrative: (id, t, out, o = 0) => (BY_ID.has(id) ? "outside" : eph.illustrative(id, t, out, o)),
  };
}

const offset = new Float64Array(3);

/**
 * T-155 (VN-INF-001): the Sun's elevation above a landing site's horizon at TDB time t, degrees, from the body's and
 * the Sun's positions (any common frame, km; ecliptic J2000 like surfaceOffset). The site's up is its radius vector
 * on the body's sphere. Null when the body has no rotation model.
 */
export function sunElevation(
  site: LandingSite,
  t: number,
  body: ArrayLike<number>,
  sun: ArrayLike<number>,
): number | null {
  if (!surfaceOffset(site, t, offset)) return null;
  const r = Math.hypot(offset[0]!, offset[1]!, offset[2]!);
  const sx = sun[0]! - body[0]! - offset[0]!;
  const sy = sun[1]! - body[1]! - offset[1]!;
  const sz = sun[2]! - body[2]! - offset[2]!;
  const s = Math.hypot(sx, sy, sz);
  return Math.asin((offset[0]! * sx + offset[1]! * sy + offset[2]! * sz) / (r * s)) / DEG;
}

/** Local night: the Sun's centre below the horizon. */
export const isLocalNight = (elevationDeg: number): boolean => elevationDeg < 0;
