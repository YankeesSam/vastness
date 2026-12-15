// T-254 (VN-SCN-017): the 88 IAU constellations. public/stars/constellations.json holds, per constellation, its IAU
// abbreviation and name, a label place, its line figure and its boundary, as J2000 right ascension and declination
// in degrees, built by tools/sky/constellations.ts from d3-celestial (Olaf Frohn, BSD 3-Clause; the boundaries are
// Davenhall and Leggett 1989, VizieR VI/49, precessed to J2000). Serpens has two boundary polygons (Caput and Cauda).
// Pure: no three.js or DOM.

import { eclipticFromEquatorial } from "../frames.ts";
import { unitFromRaDec } from "./stars.ts";

export interface Constellation {
  /** IAU abbreviation, e.g. "Ori". */
  id: string;
  name: string;
  /** Label place: right ascension, declination, degrees. */
  label: [number, number];
  /** Line figure: polylines, each ra, dec, ra, dec, ... in degrees. */
  lines: number[][];
  /** Boundary polygons (not closed: the last vertex joins the first), each ra, dec, ... in degrees. */
  bounds: number[][];
}

export interface ConstellationFile {
  source: string;
  licence: string;
  retrieved: string;
  constellations: Constellation[];
}

/** VN-SCN-017: the IAU's 88. */
export const CONSTELLATION_COUNT = 88;

const ID = /^[A-Z][A-Za-z]{2}$/;
const finitePairs = (a: unknown): a is number[] =>
  Array.isArray(a) && a.length >= 4 && a.length % 2 === 0 && a.every((x) => typeof x === "number" && isFinite(x));

/** Checks a parsed constellation file; throws one error listing every problem. */
export function validateConstellations(json: unknown): ConstellationFile {
  const f = json as Partial<ConstellationFile> | null;
  const errs: string[] = [];
  if (!f || !Array.isArray(f.constellations)) throw new Error("constellations: expected { constellations: [...] }");
  for (const k of ["source", "licence", "retrieved"] as const)
    if (typeof f[k] !== "string" || !f[k]) errs.push(`${k} missing`);
  const ids = new Set<string>();
  for (const c of f.constellations) {
    const bad = (m: string) => errs.push(`${String(c?.id)}: ${m}`);
    if (!ID.test(c?.id ?? "")) bad("id must be an IAU abbreviation");
    else if (ids.has(c.id)) bad("duplicate id");
    else ids.add(c.id);
    if (typeof c.name !== "string" || !c.name) bad("name missing");
    if (!(Array.isArray(c.label) && c.label.length === 2 && c.label.every((x) => typeof x === "number" && isFinite(x))))
      bad("label must be [ra, dec]");
    if (!Array.isArray(c.lines) || !c.lines.every(finitePairs)) bad("lines must be polylines of ra, dec pairs");
    if (!Array.isArray(c.bounds) || c.bounds.length === 0 || !c.bounds.every((b) => finitePairs(b) && b.length >= 6))
      bad("bounds must be polygons of at least three ra, dec pairs");
    for (const arr of [...(c.lines ?? []), ...(c.bounds ?? []), c.label ?? []])
      for (let i = 0; i < arr.length; i += 2)
        if (!(arr[i]! >= 0 && arr[i]! < 360 && Math.abs(arr[i + 1]!) <= 90)) {
          bad(`coordinate out of range at ${arr[i]}, ${arr[i + 1]}`);
          break;
        }
  }
  if (ids.size !== CONSTELLATION_COUNT) errs.push(`${ids.size} constellations, expected ${CONSTELLATION_COUNT}`);
  if (errs.length) throw new Error(`constellations: ${errs.length} problem(s)\n  ${errs.join("\n  ")}`);
  return f as ConstellationFile;
}

/** The shorter signed difference b - a of two right ascensions, degrees in (-180, 180]. */
const dRa = (a: number, b: number): number => {
  const d = (((b - a) % 360) + 360) % 360;
  return d > 180 ? d - 360 : d;
};

/**
 * A boundary ring densified to at most `stepDeg` between points, interpolating linearly in right ascension and
 * declination: the IAU boundaries run along hour circles and parallels (of B1875; within a few arcminutes of J2000's
 * over most of the sky), so a straight chord between two far vertices on a parallel would cut across the sky.
 * Returns ra, dec pairs, closed (the first point repeated at the end).
 */
export function densifyRing(ring: readonly number[], stepDeg = 1): number[] {
  const out: number[] = [];
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const ra0 = ring[2 * i]!;
    const de0 = ring[2 * i + 1]!;
    const j = (i + 1) % n;
    const dr = dRa(ra0, ring[2 * j]!);
    const dd = ring[2 * j + 1]! - de0;
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(dr) * Math.cos((de0 * Math.PI) / 180), Math.abs(dd)) / stepDeg),
    );
    for (let s = 0; s < steps; s++) {
      const f = s / steps;
      out.push((((ra0 + f * dr) % 360) + 360) % 360, de0 + f * dd);
    }
  }
  out.push(out[0]!, out[1]!);
  return out;
}

const p = new Float64Array(3);
const v = new Float64Array(3);

/**
 * Whether the direction (ra, dec, degrees) lies inside the densified ring: the winding angle of the ring seen from
 * the direction, summed on the sphere (so the polar constellations, which go round a pole, work too). A ring winds
 * the same way round a direction and round its opposite, so the direction must also be on the ring's side of the sky
 * (within 90 deg of the mean of its vertices; every constellation is smaller than a hemisphere).
 */
export function insideRing(dense: readonly number[], raDeg: number, decDeg: number): boolean {
  unitFromRaDec(raDeg, decDeg, p);
  let sum = 0;
  let px = 0;
  let py = 0;
  let pz = 0;
  let first = true;
  let mx = 0;
  let my = 0;
  let mz = 0;
  for (let i = 0; i < dense.length; i += 2) {
    unitFromRaDec(dense[i]!, dense[i + 1]!, v);
    // the vertex projected on the tangent plane at p
    mx += v[0]!;
    my += v[1]!;
    mz += v[2]!;
    const d = v[0]! * p[0]! + v[1]! * p[1]! + v[2]! * p[2]!;
    const tx = v[0]! - d * p[0]!;
    const ty = v[1]! - d * p[1]!;
    const tz = v[2]! - d * p[2]!;
    if (!first) {
      const cx = py * tz - pz * ty;
      const cy = pz * tx - px * tz;
      const cz = px * ty - py * tx;
      const sin = cx * p[0]! + cy * p[1]! + cz * p[2]!;
      const cos = px * tx + py * ty + pz * tz;
      sum += Math.atan2(sin, cos);
    }
    px = tx;
    py = ty;
    pz = tz;
    first = false;
  }
  return Math.abs(sum) > Math.PI && mx * p[0]! + my * p[1]! + mz * p[2]! > 0;
}

/** Densified boundaries per constellation, for constellationAt. */
export function indexBounds(file: ConstellationFile): { id: string; rings: number[][] }[] {
  return file.constellations.map((c) => ({ id: c.id, rings: c.bounds.map((b) => densifyRing(b, 0.5)) }));
}

/** The constellation (IAU abbreviation) a J2000 direction lies in, or null if none matched (a gap in the data). */
export function constellationAt(index: ReturnType<typeof indexBounds>, raDeg: number, decDeg: number): string | null {
  for (const c of index) if (c.rings.some((r) => insideRing(r, raDeg, decDeg))) return c.id;
  return null;
}

/** Ecliptic J2000 unit vector of a J2000 right ascension and declination (degrees), into out[o..o+2]. */
function eclipticUnit(raDeg: number, decDeg: number, out: Float64Array, o: number): void {
  unitFromRaDec(raDeg, decDeg, eq);
  eclipticFromEquatorial(eq, ec);
  out[o] = ec[0]!;
  out[o + 1] = ec[1]!;
  out[o + 2] = ec[2]!;
}
const eq = new Float64Array(3);
const ec = new Float64Array(3);

/**
 * VN-SCN-017: line segments (two ecliptic J2000 unit vectors each, 6 numbers) of every figure, or of every boundary
 * densified to `stepDeg`. Seen from the centre (the camera sits there), a straight segment between two directions is
 * drawn as the great circle between them.
 */
export function constellationSegments(file: ConstellationFile, what: "lines" | "bounds", stepDeg = 1): Float64Array {
  const polys: number[][] =
    what === "lines"
      ? file.constellations.flatMap((c) => c.lines)
      : file.constellations.flatMap((c) => c.bounds.map((b) => densifyRing(b, stepDeg)));
  const n = polys.reduce((s, p) => s + p.length / 2 - 1, 0);
  const out = new Float64Array(6 * n);
  let k = 0;
  for (const p of polys)
    for (let i = 0; i + 3 < p.length; i += 2) {
      eclipticUnit(p[i]!, p[i + 1]!, out, 6 * k);
      eclipticUnit(p[i + 2]!, p[i + 3]!, out, 6 * k + 3);
      k++;
    }
  return out;
}

/** VN-SCN-017: each constellation's label place as an ecliptic J2000 unit vector, with its name. */
export function constellationLabels(file: ConstellationFile): { name: string; id: string; dir: Float64Array }[] {
  return file.constellations.map((c) => {
    const dir = new Float64Array(3);
    eclipticUnit(c.label[0], c.label[1], dir, 0);
    return { name: c.name, id: c.id, dir };
  });
}
