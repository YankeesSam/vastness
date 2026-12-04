// VN-EXT-025: the heliosphere's boundaries and the Oort cloud as shells around the Sun, at published estimated sizes.
// The heliosphere's nose faces the interstellar wind (the direction the neutral interstellar helium arrives from,
// McComas et al. 2015, IBEX: ecliptic J2000 longitude 255.7 deg, latitude 5.1 deg) and it stretches tailward. Each
// shell is axisymmetric about that axis: r(theta) = r_nose * (1 + (tail - 1) * ((1 - cos theta) / 2)^3), so it keeps
// near its nose radius over the upwind hemisphere (where both Voyagers crossed) and reaches tail x r_nose straight
// downwind. The measured north-south asymmetry (V1 met the shock at 94 AU, V2 at 84 AU) is not modelled; the test
// holds each crossing within 10 percent. Sizes:
// - termination shock: nose 89 AU, between the Voyager crossings (Stone et al. 2005, 2008); tail 2x (global models);
// - heliopause: nose 120 AU (V1 121.6 AU in 2012, V2 119.0 AU in 2018; Stone et al. 2013, 2019); tail 4x, a model
//   choice: the heliotail's length is not measured;
// - bow wave: nose 230 AU (Zank et al. 2013; a bow wave rather than a shock, McComas et al. 2012); open downwind, so
//   the scene draws only its upwind side (upwind per vertex);
// - Oort cloud, inner and outer edge: 2,000 and 100,000 AU, round (never observed: estimates from comet orbits,
//   Oort 1950, Hills 1981; the outer edge is commonly given as 100,000 to 200,000 AU).
// Pure: no three.js or DOM. Positions in km, ecliptic J2000, from the Sun.

import { AU_KM } from "./constants.ts";

const DEG = Math.PI / 180;
const NOSE_LON = 255.7 * DEG;
const NOSE_LAT = 5.1 * DEG;

/** Unit vector toward the heliosphere's nose (upwind), ecliptic J2000. */
export const NOSE: readonly number[] = [
  Math.cos(NOSE_LAT) * Math.cos(NOSE_LON),
  Math.cos(NOSE_LAT) * Math.sin(NOSE_LON),
  Math.sin(NOSE_LAT),
];

/** One light-year, AU (Julian year x c). */
export const LY_AU = (365.25 * 86_400 * 299_792.458) / AU_KM;

export interface Boundary {
  readonly id: string;
  readonly name: string;
  /** Radius toward the nose, AU. */
  readonly noseAu: number;
  /** Radius straight downwind over radius at the nose (1: round). */
  readonly tail: number;
  /** Open downwind: draw the upwind side only. */
  readonly upwindOnly: boolean;
  /** An estimate never measured in place. */
  readonly estimated: boolean;
  /** RGB 0..1. */
  readonly colour: readonly [number, number, number];
  /** Where the label sits: degrees from the nose toward ecliptic north (spread so neighbours do not overlap). */
  readonly labelDeg: number;
}

/** Ordered outward. */
export const BOUNDARIES: readonly Boundary[] = [
  {
    id: "termination-shock",
    name: "Termination shock",
    noseAu: 89,
    tail: 2,
    upwindOnly: false,
    estimated: false,
    colour: [0.45, 0.75, 1],
    labelDeg: 0,
  },
  {
    id: "heliopause",
    name: "Heliopause",
    noseAu: 120,
    tail: 4,
    upwindOnly: false,
    estimated: false,
    colour: [0.55, 0.6, 1],
    labelDeg: 50,
  },
  {
    id: "bow-wave",
    name: "Bow wave",
    noseAu: 230,
    tail: 4,
    upwindOnly: true,
    estimated: true,
    colour: [0.75, 0.55, 1],
    labelDeg: 100,
  },
  {
    id: "oort-inner",
    name: "Oort cloud, inner edge",
    noseAu: 2_000,
    tail: 1,
    upwindOnly: false,
    estimated: true,
    colour: [0.6, 0.8, 0.9],
    labelDeg: 0,
  },
  {
    id: "oort-outer",
    name: "Oort cloud, outer edge",
    noseAu: 100_000,
    tail: 1,
    upwindOnly: false,
    estimated: true,
    colour: [0.6, 0.8, 0.9],
    labelDeg: 50,
  },
];

export function boundary(id: string): Boundary {
  const b = BOUNDARIES.find((x) => x.id === id);
  if (!b) throw new Error(`heliosphere: no boundary ${id}`);
  return b;
}

/** Radius of the shell along the unit direction `u` (ecliptic J2000), AU. */
export function boundaryRadiusAu(b: Boundary, u: ArrayLike<number>): number {
  if (b.tail === 1) return b.noseAu;
  const c = u[0]! * NOSE[0]! + u[1]! * NOSE[1]! + u[2]! * NOSE[2]!;
  const s = (1 - c) / 2;
  return b.noseAu * (1 + (b.tail - 1) * s * s * s);
}

export interface BoundaryMesh {
  /** xyz km from the Sun, ecliptic J2000. */
  positions: Float64Array;
  /** cos of the angle from the nose, per vertex. */
  upwind: Float32Array;
  index: Uint32Array;
}

/** A latitude-longitude sphere about the nose axis, `rings` from nose to tail and `segments` around, at the shell's radius. */
export function boundaryMesh(b: Boundary, rings: number, segments: number): BoundaryMesh {
  // basis: n (nose), e1 perpendicular to n in the ecliptic plane, e2 = n x e1
  const n = NOSE;
  const e1 = [-n[1]!, n[0]!, 0];
  const l1 = Math.hypot(e1[0]!, e1[1]!);
  e1[0]! /= l1;
  e1[1]! /= l1;
  const e2 = [n[1]! * e1[2]! - n[2]! * e1[1]!, n[2]! * e1[0]! - n[0]! * e1[2]!, n[0]! * e1[1]! - n[1]! * e1[0]!];
  const count = (rings + 1) * (segments + 1);
  const positions = new Float64Array(3 * count);
  const upwind = new Float32Array(count);
  const u = [0, 0, 0];
  let k = 0;
  for (let i = 0; i <= rings; i++) {
    const th = (Math.PI * i) / rings;
    const ct = Math.cos(th);
    const st = Math.sin(th);
    for (let j = 0; j <= segments; j++) {
      const ph = (2 * Math.PI * j) / segments;
      const cp = Math.cos(ph) * st;
      const sp = Math.sin(ph) * st;
      for (let a = 0; a < 3; a++) u[a] = ct * n[a]! + cp * e1[a]! + sp * e2[a]!;
      const r = boundaryRadiusAu(b, u) * AU_KM;
      positions[3 * k] = r * u[0]!;
      positions[3 * k + 1] = r * u[1]!;
      positions[3 * k + 2] = r * u[2]!;
      upwind[k] = ct;
      k++;
    }
  }
  const index = new Uint32Array(6 * rings * segments);
  let q = 0;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j;
      const c = a + segments + 1;
      index.set([a, c, a + 1, a + 1, c, c + 1], q);
      q += 6;
    }
  }
  return { positions, upwind, index };
}

/** Camera distance over nose radius where a shell starts to show, and where it is fully shown. */
const IN_START = 1.2;
const IN_FULL = 3;
/** ... and where it starts to go and has gone, far out, when it is a few pixels across. */
const OUT_START = 1e3;
const OUT_END = 1e4;

/**
 * VN-EXT-025: how much of a shell shows (0..1) for a camera `km` from the Sun: nothing until the camera is out past
 * it (a shell drawn around the camera would veil the whole view), in with the logarithm of the distance to fully shown
 * at 3x its nose radius, out again from 1000x to 10000x where it would only be a smudge.
 */
export function boundaryFade(b: Boundary, km: number): number {
  const x = km / (b.noseAu * AU_KM);
  if (!(x > IN_START) || x >= OUT_END) return 0;
  if (x < IN_FULL) return Math.log(x / IN_START) / Math.log(IN_FULL / IN_START);
  if (x <= OUT_START) return 1;
  return 1 - Math.log(x / OUT_START) / Math.log(OUT_END / OUT_START);
}

/** "Heliopause · 120 AU"; estimates say so, and distances of 10,000 AU or more also in light-years. */
export function boundaryLabel(b: Boundary): string {
  const au = `${b.noseAu.toLocaleString("en-US")} AU`;
  const ly = b.noseAu >= 10_000 ? ` (${(b.noseAu / LY_AU).toFixed(1)} ly)` : "";
  return `${b.name}${b.estimated ? " (est.)" : ""} · ${au}${ly}`;
}

/** The label point of a shell: on the shell, labelDeg from the nose toward ecliptic north; km, ecliptic J2000. */
export function boundaryLabelPoint(b: Boundary, out: Float64Array): Float64Array {
  // north component perpendicular to the nose
  const z = [-NOSE[2]! * NOSE[0]!, -NOSE[2]! * NOSE[1]!, 1 - NOSE[2]! * NOSE[2]!];
  const l = Math.hypot(z[0]!, z[1]!, z[2]!);
  const a = b.labelDeg * DEG;
  for (let i = 0; i < 3; i++) out[i] = Math.cos(a) * NOSE[i]! + (Math.sin(a) * z[i]!) / l;
  const r = boundaryRadiusAu(b, out) * AU_KM;
  for (let i = 0; i < 3; i++) out[i]! *= r;
  return out;
}

// VN-EXT-028: the Oort cloud as a population of model comets between the edges above. Never observed: the shape
// follows the simulations of its formation. Number density n(r) ~ r^-3.5 (Duncan, Quinn & Tremaine 1987), so
// dN/dr ~ r^-1.5 and r = (a^-1/2 - u (a^-1/2 - b^-1/2))^-2 for uniform u. Directions start isotropic; the inner
// (Hills) cloud is flattened toward the ecliptic (it keeps more of the planetesimal disc's plane: Hills 1981, Kaib &
// Quinn 2008) by scaling z by 0.25 at the inner edge, rising with log r to 1 (round) at 20,000 AU and beyond.
// Deterministic (mulberry32, one stream; each comet takes four draws, so a smaller count is a prefix of a larger).

/** The seed the scene uses. */
export const OORT_SEED = 0x0a7c10d;
/** The label of the population. */
export const OORT_LABEL = "Oort cloud comets (model, never observed directly)";

const OORT_FLAT_INNER = 0.25;
const OORT_ROUND_AU = 20_000;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `n` model comets, xyz km from the Sun, ecliptic J2000. */
export function oortCloud(n: number, seed: number): Float64Array {
  const inner = boundary("oort-inner").noseAu;
  const outer = boundary("oort-outer").noseAu;
  const ia = 1 / Math.sqrt(inner);
  const ib = 1 / Math.sqrt(outer);
  const rnd = mulberry32(seed);
  const out = new Float64Array(3 * n);
  for (let k = 0; k < n; k++) {
    const u = rnd();
    const r = Math.min(outer, Math.max(inner, (ia - u * (ia - ib)) ** -2));
    const z0 = 2 * rnd() - 1;
    const ph = 2 * Math.PI * rnd();
    rnd(); // reserved: keeps four draws per comet
    const flat =
      r >= OORT_ROUND_AU
        ? 1
        : OORT_FLAT_INNER + ((1 - OORT_FLAT_INNER) * Math.log(r / inner)) / Math.log(OORT_ROUND_AU / inner);
    const s = Math.sqrt(1 - z0 * z0);
    const x = s * Math.cos(ph);
    const y = s * Math.sin(ph);
    const z = z0 * flat;
    const l = (r * AU_KM) / Math.hypot(x, y, z);
    out[3 * k] = x * l;
    out[3 * k + 1] = y * l;
    out[3 * k + 2] = z * l;
  }
  return out;
}

/** VN-EXT-028: how much of the population shows for a camera `km` from the Sun: in and out with the cloud's edges. */
export function oortFade(km: number): number {
  return Math.max(boundaryFade(boundary("oort-inner"), km), boundaryFade(boundary("oort-outer"), km));
}
