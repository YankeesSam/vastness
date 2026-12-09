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
  /** T-189 (VN-EXT-029): the shipped mesh's radius under each landing site on this body, km, by site ID. */
  sitesKm?: Record<string, number>;
  sha256: string;
  bytes: number;
}

export interface ShapesManifest {
  source: string;
  retrieved: string;
  bodies: Record<string, ShapeEntry>;
}

/**
 * A PDS vertex-facet table: a "nv nf" line, nv lines "i x y z", nf lines "i a b c" (1-based); or (T-168, the PDS4
 * layout of Gaskell's Phoebe) an "nv" line, the vertices, an "nf" line, the facets.
 */
export function parseVertexFacet(text: string): Shape {
  let lines = text.split(/\r?\n/).filter((l) => l.trim());
  let [nv, nf] = lines[0]!.trim().split(/\s+/).map(Number);
  if (nf === undefined && Number.isInteger(nv)) {
    nf = Number(lines[1 + nv!]?.trim());
    lines = [`${nv} ${nf}`, ...lines.slice(1, 1 + nv!), ...lines.slice(2 + nv!)];
  }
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
 * (km; T-166: Tempel 1's end in a "# flag" comment, dropped), then after "coordIndex [" nf lines "a b c -1" (0-based). Triangles facing inward are turned outward.
 */
export function parsePlateVrml(text: string): Shape {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => /^#\s+\d+\s+\d+\s*$/.test(l));
  if (at < 0) throw new Error("plate VRML: no vertex and facet count");
  const [nv, nf] = lines[at]!.slice(1).trim().split(/\s+/).map(Number) as [number, number];
  const position = new Float64Array(3 * nv);
  for (let i = 0; i < nv; i++) {
    const f = (lines[at + 1 + i] ?? "").replace(/#.*/, "").trim().split(/\s+/).map(Number);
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

/**
 * T-168: a PDS4 plate table (the Cassini ISS shape models of Saturn's small moons by P. Thomas): an "nv nf" line, nv
 * lines "x y z" (km), nf lines "a b c", 1-based or (Janus's) 0-based: 0-based when any index is 0. Triangles facing
 * inward are turned outward.
 */
export function parsePlateTable(text: string): Shape {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const [nv, nf] = lines[0]!.trim().split(/\s+/).map(Number) as [number, number];
  if (!Number.isInteger(nv) || !Number.isInteger(nf) || lines.length !== 1 + nv + nf)
    throw new Error(`plate table: header ${lines[0]!.trim()} does not match ${lines.length - 1} rows`);
  const position = new Float64Array(3 * nv);
  for (let i = 0; i < nv; i++) {
    const f = lines[1 + i]!.trim().split(/\s+/).map(Number);
    if (f.length !== 3 || f.some((x) => !Number.isFinite(x))) throw new Error(`plate table: bad vertex row ${i + 1}`);
    position.set(f, 3 * i);
  }
  const plates = lines.slice(1 + nv).map((l) => l.trim().split(/\s+/).map(Number));
  const base = plates.some((f) => f.includes(0)) ? 0 : 1;
  const index = new Uint32Array(3 * nf);
  plates.forEach((f, i) => {
    if (f.length !== 3 || f.some((x) => !Number.isInteger(x) || x < base || x >= nv + base))
      throw new Error(`plate table: bad plate row ${i + 1}`);
    index.set(
      f.map((x) => x - base),
      3 * i,
    );
  });
  const shape = { position, index };
  if (volume(shape) < 0)
    for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2]!, index[t + 1]!];
  return shape;
}

/**
 * T-168 (and T-136): a radius grid (PDS SBN Stooke and Thomas models): rows "longitude latitude radius" (Stooke) or
 * "latitude longitude radius" (Thomas, `order` "lat-lon") (degrees, km) every `step` degrees, longitude 0..360 (360 repeating 0) and latitude -90..90. Longitudes are `west` positive for
 * planetary satellites (the IAU convention the labels state) or `east`; the mesh is body-fixed with x toward 0 E and
 * y toward 90 E. One vertex per pole (the mean of its row), triangles counter-clockwise from outside.
 */
export function parseRadiusGrid(text: string, sense: "west" | "east", order: "lon-lat" | "lat-lon" = "lon-lat"): Shape {
  const cells = new Map<string, number>();
  const lons = new Set<number>();
  const lats = new Set<number>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = line.trim().split(/\s+/).map(Number);
    if (f.length !== 3 || f.some((x) => !Number.isFinite(x))) throw new Error(`radius grid: bad row "${line.trim()}"`);
    if (order === "lat-lon") [f[0], f[1]] = [f[1]!, f[0]!];
    const east = (((sense === "west" ? -f[0]! : f[0]!) % 360) + 360) % 360;
    cells.set(`${east} ${f[1]}`, f[2]!);
    lons.add(east);
    lats.add(f[1]!);
  }
  const lon = [...lons].sort((a, b) => a - b);
  const lat = [...lats].sort((a, b) => a - b);
  const step = lon[1]! - lon[0]!;
  if (
    lon.some((x, k) => x !== k * step) ||
    lon.length * step !== 360 ||
    lat[0] !== -90 ||
    lat.some((x, k) => x !== -90 + k * step) ||
    lat.at(-1) !== 90 ||
    [...lon].some((x) => lat.some((y) => !cells.has(`${x} ${y}`)))
  )
    throw new Error(`radius grid: not a full ${step}-degree grid (${lon.length} longitudes, ${lat.length} latitudes)`);
  const nLon = lon.length;
  const rings = lat.slice(1, -1);
  const position = new Float64Array(3 * (nLon * rings.length + 2));
  const D = Math.PI / 180;
  const put = (k: number, la: number, lo: number, r: number): void => {
    position.set(
      [r * Math.cos(la * D) * Math.cos(lo * D), r * Math.cos(la * D) * Math.sin(lo * D), r * Math.sin(la * D)],
      3 * k,
    );
  };
  const pole = (la: number): number => lon.reduce((s, x) => s + cells.get(`${x} ${la}`)!, 0) / nLon;
  rings.forEach((la, j) => lon.forEach((lo, i) => put(j * nLon + i, la, lo, cells.get(`${lo} ${la}`)!)));
  const south = nLon * rings.length;
  const north = south + 1;
  put(south, -90, 0, pole(-90));
  put(north, 90, 0, pole(90));
  const v = (j: number, i: number): number => j * nLon + (i % nLon);
  const index: number[] = [];
  for (let i = 0; i < nLon; i++) {
    // east x north points outward: (here, east, north) is counter-clockwise from outside
    index.push(south, v(0, i + 1), v(0, i));
    for (let j = 0; j + 1 < rings.length; j++)
      index.push(v(j, i), v(j, i + 1), v(j + 1, i + 1), v(j, i), v(j + 1, i + 1), v(j + 1, i));
    index.push(v(rings.length - 1, i), v(rings.length - 1, i + 1), north);
  }
  return { position, index: Uint32Array.from(index) };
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

/**
 * T-189 (VN-EXT-029): the distance from the centre to where the ray at planetocentric latitude and east longitude
 * (degrees) leaves the mesh, km: the farthest crossing, so a site under an overhang sits on the outer surface.
 */
export function surfaceRadius(s: Shape, latDeg: number, lonDeg: number): number {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const d = [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
  const p = s.position;
  let best = NaN;
  for (let t = 0; t < s.index.length; t += 3) {
    const [a, b, c] = [3 * s.index[t]!, 3 * s.index[t + 1]!, 3 * s.index[t + 2]!];
    // Moller-Trumbore from the origin
    const e1 = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const e2 = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const h = [d[1]! * e2[2]! - d[2]! * e2[1]!, d[2]! * e2[0]! - d[0]! * e2[2]!, d[0]! * e2[1]! - d[1]! * e2[0]!];
    const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
    if (Math.abs(det) < 1e-15) continue;
    const sv = [-p[a]!, -p[a + 1]!, -p[a + 2]!];
    const u = (sv[0]! * h[0]! + sv[1]! * h[1]! + sv[2]! * h[2]!) / det;
    if (u < -1e-12 || u > 1 + 1e-12) continue;
    const q = [sv[1]! * e1[2]! - sv[2]! * e1[1]!, sv[2]! * e1[0]! - sv[0]! * e1[2]!, sv[0]! * e1[1]! - sv[1]! * e1[0]!];
    const v = (d[0]! * q[0]! + d[1]! * q[1]! + d[2]! * q[2]!) / det;
    if (v < -1e-12 || u + v > 1 + 1e-12) continue;
    const r = (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
    if (r > 0 && !(r <= best)) best = r;
  }
  return best;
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

/**
 * T-168 (VN-EXT-024: at true size, oriented by the IAU model): problems with a shape against the IAU triaxial radii
 * Horizons uses (a along the prime meridian, c along the pole), empty when it holds. The mean radius (of the sphere of
 * the shape's volume) within 10 percent of the radii's geometric mean guards scale and units (the ellipsoid is not the
 * shape, and Voyager-era grids differ from it by a few percent); where a exceeds b by 5 percent, the equator must reach
 * further toward 0 and 180 E than toward 90 and 270 E, so a model in another frame (a long axis turned) fails.
 */
export function checkAgainstRadii(s: Shape, radii: readonly [number, number, number]): string[] {
  const out: string[] = [];
  const r = meanRadius(volume(s));
  const ref = Math.cbrt(radii[0] * radii[1] * radii[2]);
  if (Math.abs(r / ref - 1) > 0.1) out.push(`mean radius ${r.toFixed(2)} km, the IAU radii give ${ref.toFixed(2)}`);
  if (radii[0] > 1.05 * radii[1]) {
    const p = equatorProfile(s, 10, 15);
    const near = (lon: number): number => (p[(lon / 10 + 35) % 36]! + p[lon / 10]! + p[(lon / 10 + 1) % 36]!) / 3;
    const along = (near(0) + near(180)) / 2;
    const across = (near(90) + near(270)) / 2;
    if (!(along > across))
      out.push(
        `equator ${along.toFixed(1)} km toward 0/180 E, ${across.toFixed(1)} km toward 90/270 E: long axis not on the prime meridian`,
      );
  }
  return out;
}

/**
 * T-136 (D-022): which longitude sense makes a radius grid agree with a reference shape of the same body: the RMS of
 * their equatorial radius profiles (10-degree bins within 12 degrees of the equator), each sense. Thomas's collection
 * labels its grids "planetocentric" only; its Phobos grid against Gaskell's Phobos (whose frame is shown by Stickney)
 * settles the sense for its Deimos too.
 */
export function gridSense(
  grid: string,
  order: "lon-lat" | "lat-lon",
  reference: Shape,
): { sense: "west" | "east"; rms: Record<"west" | "east", number> } {
  const ref = equatorProfile(reference, 10, 12);
  const rms = Object.fromEntries(
    (["west", "east"] as const).map((sense) => {
      const p = equatorProfile(parseRadiusGrid(grid, sense, order), 10, 12);
      return [sense, Math.sqrt(p.reduce((a, v, k) => a + (v - ref[k]!) ** 2, 0) / p.length)];
    }),
  ) as Record<"west" | "east", number>;
  return { sense: rms.west <= rms.east ? "west" : "east", rms };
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
