import { CATALOG } from "../../app/catalog";
import { BODIES, type Body, type BodyId } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import { moonParent } from "../../core/moons";
import { neighbourById, neighbourRadiusKm } from "../../core/neighbours";
import { lightTime } from "../../core/lighttime";
import { bodyRadiusKm, landingById } from "../../core/landings";
import { mapBodies, mapSmall, moonRadius, scaleTable } from "../../core/scale/mapping";
import { CRAFT_MODELS } from "../spacecraft/catalog";

// VN-SCN-001, VN-CAT-006: the objects in the scene and their float64 world positions (scene frame, km) for a time.
// Bodies come first (drawn as spheres, in DRAWN_BODIES order), then the catalog's spacecraft (markers, and models up close), then its
// dwarf planets and major moons (markers and spheres, VN-SCN-008), its comets (markers and tails, VN-EXT-015), then its Earth satellites (markers near Earth, VN-CAT-007), then the neighbour stars (VN-EXT-032).

/** Sun, planets in order from the Sun, the Moon after Earth. */
export const DRAWN_BODIES: readonly Body[] = [10, 199, 299, 399, 301, 499, 599, 699, 799, 899].map(
  (id) => BODIES[id as keyof typeof BODIES],
);

/** VN-SCL-002: the scale table for DRAWN_BODIES, in the same order. */
export const SCALE_TABLE = scaleTable(DRAWN_BODIES.map((b) => b.horizonsId as BodyId));

/** A spacecraft's nominal size for the camera (closest approach, framing), km, where no published model gives it. */
export const SPACECRAFT_RADIUS_KM = 0.005;

/**
 * T-144: a neighbour star's size for the camera (fly-to, closest approach) where no measured diameter gives one: about
 * Jupiter's, the size of the brown dwarfs and late M dwarfs that make up most of those. Its sphere is not drawn.
 */
export const STAR_NOMINAL_RADIUS_KM = 70_000;

/** A comet nucleus's nominal radius, km, where the catalog gives no published one (nuclei are about 1 to 30 km). */
export const COMET_RADIUS_KM = 5;

/**
 * VN-EXT-029: a landing site's size for the camera, as a fraction of its body's radius: fly-to frames it from a fifth
 * of the body's radius up (680 km on Mars), and the camera stops about 180 km above Mars. Its marker is not sized by it.
 */
export const LANDING_RADIUS_FRACTION = 0.05;

export interface SceneObject {
  id: number;
  name: string;
  radiusKm: number;
  kind: "body" | "spacecraft" | "dwarf" | "asteroid" | "moon" | "comet" | "satellite" | "star" | "landing";
}

export const SCENE_OBJECTS: readonly SceneObject[] = [
  ...DRAWN_BODIES.map((b) => ({ id: b.horizonsId, name: b.name, radiusKm: b.radiusKm, kind: "body" as const })),
  ...CATALOG.objects
    // T-244 (VN-CAT-014): spent hardware is drawn as a craft
    .filter((o) => o.type === "spacecraft" || o.type === "hardware")
    .map((o) => ({
      id: o.id,
      name: o.name,
      radiusKm: CRAFT_MODELS.get(o.id)?.radiusKm ?? SPACECRAFT_RADIUS_KM,
      kind: "spacecraft" as const,
    })),
  ...CATALOG.objects
    .filter((o) => o.type === "dwarf")
    .map((o) => ({ id: o.id, name: o.name, radiusKm: o.radius_km ?? COMET_RADIUS_KM, kind: "dwarf" as const })),
  // T-185 (VN-EXT-024): asteroids drawn as bodies (Vesta), like the dwarf planets with their own layer
  ...CATALOG.objects
    .filter((o) => o.type === "asteroid")
    .map((o) => ({ id: o.id, name: o.name, radiusKm: o.radius_km ?? COMET_RADIUS_KM, kind: "asteroid" as const })),
  ...CATALOG.objects
    .filter((o) => o.type === "moon" && o.radius_km !== undefined)
    .map((o) => ({ id: o.id, name: o.name, radiusKm: o.radius_km!, kind: "moon" as const })),
  ...CATALOG.objects
    .filter((o) => o.type === "comet")
    .map((o) => ({ id: o.id, name: o.name, radiusKm: o.radius_km ?? COMET_RADIUS_KM, kind: "comet" as const })),
  ...CATALOG.objects
    .filter((o) => o.type === "satellite")
    // T-141 (VN-CAT-008): true size, half the published largest dimension
    .map((o) => ({
      id: o.id,
      name: o.name,
      radiusKm: CRAFT_MODELS.get(o.id)?.radiusKm ?? (o.size ? o.size.m / 2000 : SPACECRAFT_RADIUS_KM),
      kind: "satellite" as const,
    })),
  // T-144 (VN-EXT-032): the neighbour stars and Gaia BH1, last
  ...CATALOG.objects
    .filter((o) => o.type === "neighbour")
    .map((o) => ({
      id: o.id,
      name: o.name,
      radiusKm: neighbourRadiusKm(neighbourById(o.id)!) ?? STAR_NOMINAL_RADIUS_KM,
      kind: "star" as const,
    })),
  // T-138 (VN-EXT-029): the landing sites, after the stars
  ...CATALOG.objects
    .filter((o) => o.type === "landing")
    .map((o) => ({
      id: o.id,
      name: o.name,
      radiusKm: LANDING_RADIUS_FRACTION * bodyRadiusKm(o.parent!),
      kind: "landing" as const,
    })),
];

/** VN-EXT-029: per object, the index of the body a landing site is on, -1 for the rest. */
export const LANDING_BODY = Int32Array.from(SCENE_OBJECTS, (o) => {
  const s = o.kind === "landing" ? landingById(o.id) : undefined;
  return s ? SCENE_OBJECTS.findIndex((b) => b.id === s.body) : -1;
});

/** 1 for moons whose planet the scale table enlarges (all but Pluto's Charon). */
const PUSHED = Uint8Array.from(SCENE_OBJECTS, (o) =>
  o.kind === "moon" && DRAWN_BODIES.some((b) => b.horizonsId === moonParent(o.id)) ? 1 : 0,
);

export function objectIndex(id: number | null): number {
  return id === null ? -1 : SCENE_OBJECTS.findIndex((o) => o.id === id);
}

const state = new Float64Array(6);
const scene = new Float64Array(3);

/**
 * World positions of SCENE_OBJECTS at TDB time t into out (3 per object); ok[i] is 1 where the ephemeris gave a
 * state; outside[i] is 1 where it has none to give (not in the ephemeris, or t outside its coverage, VN-EPH-007).
 * VN-EPH-011: an orbiter outside its stored span with an illustrative orbit is placed on that orbit, ok[i] 1 and
 * illustrative[i] 1, never at an exact position. T-114: where `wanted` is 0 nothing is asked for (moons far away):
 * ok[i] 0 and outside[i] 1. Returns how many were ok. Allocates nothing.
 */
export function worldPositions(
  eph: Ephemeris,
  t: number,
  out: Float64Array,
  ok: Uint8Array,
  outside?: Uint8Array,
  illustrative?: Uint8Array,
  wanted?: Uint8Array,
): number {
  let n = 0;
  for (let i = 0; i < SCENE_OBJECTS.length; i++) {
    // VN-EXT-029: a landing site only where its body is placed (bodies and moons come first); a body not asked for
    // (a moon far away) leaves its sites out too
    const lb = LANDING_BODY[i]!;
    if ((wanted && wanted[i] === 0) || (lb >= 0 && ok[lb] === 0)) {
      ok[i] = 0;
      if (outside) outside[i] = 1;
      if (illustrative) illustrative[i] = 0;
      continue;
    }
    const id = SCENE_OBJECTS[i]!.id;
    let st = eph.has(id) ? eph.state(id, t, state) : "outside";
    let ill = 0;
    if (st === "outside" && id < 0 && eph.has(id)) {
      const s2 = eph.illustrative(id, t, state);
      if (s2 !== "outside") {
        st = s2;
        ill = 1;
      }
    }
    if (illustrative) illustrative[i] = ill;
    if (outside) outside[i] = st === "outside" ? 1 : 0;
    if (st === "ok") {
      sceneFromEcliptic(state, scene);
      out[3 * i] = scene[0]!;
      out[3 * i + 1] = scene[1]!;
      out[3 * i + 2] = scene[2]!;
      ok[i] = 1;
      n++;
    } else ok[i] = 0;
  }
  return n;
}

const earthState = new Float64Array(6);
const retarded = new Float64Array(6);
/** Scene index of Earth. */
const EARTH = SCENE_OBJECTS.findIndex((o) => o.id === 399);

/**
 * VN-SCN-012: moves the placed solar-system objects (not the stars, not Earth) of `out` to where an observer at Earth's
 * centre sees them at TDB t: each at its state at t - tau, tau its one-way light-time (VN-INF-015). An object whose
 * retarded state is not to hand (its chunk loading, an illustrative orbit) keeps its geometric place. Allocates nothing.
 * Returns how many were moved.
 */
export function apparentPositions(
  eph: Ephemeris,
  t: number,
  out: Float64Array,
  ok: Uint8Array,
  illustrative?: Uint8Array,
): number {
  if (EARTH < 0 || ok[EARTH] !== 1 || eph.state(399, t, earthState) !== "ok") return 0;
  let n = 0;
  for (let i = 0; i < SCENE_OBJECTS.length; i++) {
    if (i === EARTH || ok[i] !== 1 || (illustrative && illustrative[i] === 1)) continue;
    if (SCENE_OBJECTS[i]!.kind === "star") continue;
    if (lightTime(eph, SCENE_OBJECTS[i]!.id, t, earthState, retarded).status !== "ok") continue;
    sceneFromEcliptic(retarded, scene);
    out[3 * i] = scene[0]!;
    out[3 * i + 1] = scene[1]!;
    out[3 * i + 2] = scene[2]!;
    n++;
  }
  return n;
}

/**
 * VN-SCL-001..003: drawn positions and radii of SCENE_OBJECTS from their true positions at a scale amount (0 true,
 * 1 exaggerated): bodies by the scale mapping, spacecraft and satellites carried and pushed out of enlarged bodies.
 * Allocates nothing.
 */
export function drawnPositions(
  amount: number,
  truth: Float64Array,
  ok: Uint8Array,
  world: Float64Array,
  radius: Float64Array,
): void {
  mapBodies(SCALE_TABLE, amount, truth, ok, world, radius);
  for (let i = DRAWN_BODIES.length; i < SCENE_OBJECTS.length; i++) {
    const o = SCENE_OBJECTS[i]!;
    const b = LANDING_BODY[i]!;
    if (b >= 0) {
      // VN-EXT-029: a landing site stays on its body's drawn surface (its offset scaled with the drawn radius)
      const k = radius[b]! / SCENE_OBJECTS[b]!.radiusKm;
      radius[i] = o.radiusKm * (k > 0 ? k : 1);
      if (ok[i] && ok[b]) {
        for (let a = 0; a < 3; a++) world[3 * i + a] = world[3 * b + a]! + k * (truth[3 * i + a]! - truth[3 * b + a]!);
      }
      continue;
    }
    radius[i] = o.kind === "moon" ? moonRadius(o.radiusKm, amount, PUSHED[i] === 1) : o.radiusKm;
    if (ok[i]) mapSmall(SCALE_TABLE, truth, ok, world, radius, 3 * i, world);
  }
}
