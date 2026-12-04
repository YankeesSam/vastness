// T-127 (VN-EXT-024): measured shapes of irregular bodies from PDS Small Bodies Node vertex-facet models (body-fixed,
// km, the IAU frame). Pure: the parser, volume and mean radius, the equatorial radius profile used to check the frame
// (Stickney on Phobos), and the conversion to the glTF the scene reads (tools/models' writer: y up, so body z -> +y
// and body y -> -z, which are also the axes src/scene/bodies/orient.ts gives a sphere mesh). The fetch and the
// decimation are tools/shapes/build.ts.

import { createHash } from "node:crypto";
import type { Reduced } from "../models/reduce.ts";

export const MAX_TRIANGLES = 8000;
export const MAX_BYTES = 200_000;

export interface Shape {
  /** Vertices, km, body-fixed, 3 per vertex. */
  position: Float64Array;
  /** Triangles, 0-based, counter-clockwise seen from outside. */
  index: Uint32Array;
}

export interface ShapeEntry {
  name: string;
  file: string;
  url: string;
  credit: string;
  /** The source's vertex and triangle counts. */
  sourceVertices: number;
  sourceTriangles: number;
  triangles: number;
  /** The shipped mesh's volume and the radius of the sphere of that volume, km^3 and km. */
  volumeKm3: number;
  meanRadiusKm: number;
  sha256: string;
  bytes: number;
}

export interface ShapesManifest {
  source: string;
  retrieved: string;
  bodies: Record<string, ShapeEntry>;
}

/** A PDS vertex-facet table: a "nv nf" line, nv lines "i x y z", nf lines "i a b c" (1-based). */
export function parseVertexFacet(text: string): Shape {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const [nv, nf] = lines[0]!.trim().split(/\s+/).map(Number);
  if (!Number.isInteger(nv) || !Number.isInteger(nf) || lines.length < 1 + nv! + nf!)
    throw new Error(`vertex-facet: header ${lines[0]!.trim()} does not match ${lines.length - 1} rows`);
  const position = new Float64Array(3 * nv!);
  for (let i = 0; i < nv!; i++) {
    const f = lines[1 + i]!.trim().split(/\s+/).map(Number);
    if (f.length !== 4 || f[0] !== i + 1 || f.some((x) => !Number.isFinite(x)))
      throw new Error(`vertex-facet: bad vertex row ${i + 1}`);
    position.set(f.slice(1), 3 * i);
  }
  const index = new Uint32Array(3 * nf!);
  for (let i = 0; i < nf!; i++) {
    const f = lines[1 + nv! + i]!.trim().split(/\s+/).map(Number);
    if (f.length !== 4 || f[0] !== i + 1 || f.slice(1).some((x) => !Number.isInteger(x) || x < 1 || x > nv!))
      throw new Error(`vertex-facet: bad facet row ${i + 1}`);
    index.set(
      f.slice(1).map((x) => x - 1),
      3 * i,
    );
  }
  return { position, index };
}

/**
 * T-165: a PDS3 plate model written as VRML (the Rosetta 67P SPC models): a "# nv nf" comment line, nv lines "x y z"
 * (km), then after "coordIndex [" nf lines "a b c -1" (0-based). Triangles facing inward are turned outward.
 */
export function parsePlateVrml(text: string): Shape {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^#\s+\d+\s+\d+\s*$/.test(l));
  if (at < 0) throw new Error("plate VRML: no vertex and facet count");
  const [nv, nf] = lines[at]!.slice(1).trim().split(/\s+/).map(Number) as [number, number];
  const position = new Float64Array(3 * nv);
  for (let i = 0; i < nv; i++) {
    const f = (lines[at + 1 + i] ?? "").trim().split(/\s+/).map(Number);
    if (f.length !== 3 || f.some((x) => !Number.isFinite(x))) throw new Error(`plate VRML: bad vertex row ${i + 1}`);
    position.set(f, 3 * i);
  }
  const start = lines.findIndex((l, k) => k > at + nv && /coordIndex\s*\[/.test(l));
  if (start < 0) throw new Error("plate VRML: no coordIndex");
  const index = new Uint32Array(3 * nf);
  for (let i = 0; i < nf; i++) {
    const f = (lines[start + 1 + i] ?? "").trim().split(/\s+/).map(Number);
    if (f.length !== 4 || f[3] !== -1 || f.slice(0, 3).some((x) => !Number.isInteger(x) || x < 0 || x >= nv))
      throw new Error(`plate VRML: bad facet row ${i + 1}`);
    index.set(f.slice(0, 3), 3 * i);
  }
  const shape = { position, index };
  if (volume(shape) < 0)
    for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2]!, index[t + 1]!];
  return shape;
}

/** Enclosed volume, km^3 (positive for outward-facing triangles). */
export function volume(s: Shape): number {
  let v = 0;
  const p = s.position;
  for (let t = 0; t < s.index.length; t += 3) {
    const [a, b, c] = [3 * s.index[t]!, 3 * s.index[t + 1]!, 3 * s.index[t + 2]!];
    v +=
      p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) -
      p[a + 1]! * (p[b]! * p[c + 2]! - p[b + 2]! * p[c]!) +
      p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return v / 6;
}

export const meanRadius = (volumeKm3: number): number => Math.cbrt((3 * volumeKm3) / (4 * Math.PI));

/** Mean vertex radius within `band` degrees of the equator, per `step`-degree bin of east longitude (NaN if empty). */
export function equatorProfile(s: Shape, step = 10, band = 12): number[] {
  const sum = new Array<number>(360 / step).fill(0);
  const n = new Array<number>(360 / step).fill(0);
  for (let i = 0; i < s.position.length; i += 3) {
    const [x, y, z] = [s.position[i]!, s.position[i + 1]!, s.position[i + 2]!];
    const r = Math.hypot(x, y, z);
    if (Math.abs(Math.asin(z / r)) > (band * Math.PI) / 180) continue;
    const lon = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    const k = Math.floor(lon / step) % sum.length;
    sum[k]! += r;
    n[k]!++;
  }
  return sum.map((v, k) => v / n[k]!);
}

/** Area-weighted vertex normals, unit length. */
function normals(position: Float64Array, index: Uint32Array): Float64Array {
  const n = new Float64Array(position.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t]!, 3 * index[t + 1]!, 3 * index[t + 2]!];
    const u = [0, 1, 2].map((k) => position[b + k]! - position[a + k]!);
    const v = [0, 1, 2].map((k) => position[c + k]! - position[a + k]!);
    const x = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) n[o + k]! += x[k]!;
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    for (let k = 0; k < 3; k++) n[i + k]! /= l;
  }
  return n;
}

/** The mesh for tools/models' glTF writer: body (x, y, z) -> glTF (x, z, -y), quantized over the largest radius. */
export function toReduced(s: Shape, colour: [number, number, number]): Reduced {
  const count = s.position.length / 3;
  let rMax = 0;
  for (let i = 0; i < count; i++)
    rMax = Math.max(rMax, Math.hypot(s.position[3 * i]!, s.position[3 * i + 1]!, s.position[3 * i + 2]!));
  const nb = normals(s.position, s.index);
  const position = new Int16Array(3 * count);
  const normal = new Int8Array(4 * count);
  const col = new Uint8Array(4 * count);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [s.position[3 * i]!, s.position[3 * i + 1]!, s.position[3 * i + 2]!];
    const g = [x, z, -y];
    g.forEach((v, k) => {
      position[3 * i + k] = Math.round((v / rMax) * 32767);
      lo[k] = Math.min(lo[k]!, v);
      hi[k] = Math.max(hi[k]!, v);
    });
    const m = [nb[3 * i]!, nb[3 * i + 2]!, -nb[3 * i + 1]!];
    m.forEach((v, k) => (normal[4 * i + k] = Math.round(v * 127)));
    col.set([...colour, 255], 4 * i);
  }
  return {
    meshes: [{ position, normal, colour: col, uv: null, index: s.index, image: -1 }],
    radiusM: rMax * 1000,
    sizeM: [0, 1, 2].map((k) => (hi[k]! - lo[k]!) * 1000) as [number, number, number],
    triangles: s.index.length / 3,
  };
}

/** Problems with a shipped file's bytes against its entry; empty when it matches. */
export function verifyShape(e: ShapeEntry, b: Uint8Array): string[] {
  const out: string[] = [];
  const sha = createHash("sha256").update(b).digest("hex");
  if (sha !== e.sha256) out.push(`${e.file}: sha256 ${sha}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  if (b.length > MAX_BYTES) out.push(`${e.file}: ${b.length} bytes, over ${MAX_BYTES}`);
  if (e.triangles > MAX_TRIANGLES) out.push(`${e.file}: ${e.triangles} triangles, over ${MAX_TRIANGLES}`);
  return out;
}
