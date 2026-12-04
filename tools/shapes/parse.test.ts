import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readModel } from "../../src/scene/spacecraft/glb";
import { writeGlb } from "../models/reduce.ts";
import {
  equatorProfile,
  MAX_BYTES,
  MAX_TRIANGLES,
  meanRadius,
  parsePlateVrml,
  parseVertexFacet,
  toReduced,
  verifyShape,
  volume,
  type Shape,
  type ShapesManifest,
} from "./parse.ts";

const root = new URL("../../", import.meta.url);

/** An octahedron of radius 2 km in the PDS vertex-facet layout, triangles counter-clockwise from outside. */
const OCTA = `6 8
1 2 0 0
2 -2 0 0
3 0 2 0
4 0 -2 0
5 0 0 2
6 0 0 -2
1 1 3 5
2 3 2 5
3 2 4 5
4 4 1 5
5 3 1 6
6 2 3 6
7 4 2 6
8 1 4 6
`;

/** Back from the glTF (y up) to body-fixed km. */
function decoded(bytes: Uint8Array): Shape {
  const m = readModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const p = m.primitives[0]!;
  const n = p.position.length / 4;
  const position = new Float64Array(3 * n);
  const k = m.scaleM / 1000 / 32767;
  for (let i = 0; i < n; i++)
    position.set([p.position[4 * i]! * k, -p.position[4 * i + 2]! * k, p.position[4 * i + 1]! * k], 3 * i);
  return { position, index: Uint32Array.from(p.index) };
}

describe("shape models (T-127)", () => {
  it("VN-EXT-024: reads a PDS vertex-facet table and measures its volume", () => {
    const s = parseVertexFacet(OCTA);
    expect(s.position.length).toBe(18);
    expect([...s.index.slice(0, 3)]).toEqual([0, 2, 4]);
    expect(volume(s)).toBeCloseTo((4 / 3) * 8, 10); // octahedron of radius r: 4 r^3 / 3
    expect(meanRadius((4 / 3) * Math.PI * 27)).toBeCloseTo(3, 12);
    expect(() => parseVertexFacet(OCTA.replace("6 8", "6 9"))).toThrow(/does not match/);
    expect(() => parseVertexFacet(OCTA.replace("8 1 4 6", "8 1 4 7"))).toThrow(/facet row 8/);
  });

  it("VN-EXT-024: the glTF keeps the body frame (z up becomes y up) and the size", () => {
    const s = parseVertexFacet(OCTA);
    const back = decoded(writeGlb(toReduced(s, [100, 100, 100]), new Map()));
    for (let i = 0; i < s.position.length; i++) expect(back.position[i]!).toBeCloseTo(s.position[i]!, 3);
    expect(volume(back)).toBeCloseTo(volume(s), 3);
  });

  it("VN-DOC-002, VN-EXT-024: Phobos ships at true size in the IAU frame: volume, Stickney, budget", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    expect(readdirSync(new URL("public/shapes/", root)).sort()).toEqual(
      Object.values(m.bodies)
        .map((e) => e.file)
        .sort(),
    );
    const e = m.bodies["401"]!;
    const bytes = new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root)));
    expect(verifyShape(e, bytes)).toEqual([]);
    expect(e.triangles).toBeLessThanOrEqual(MAX_TRIANGLES);
    expect(e.bytes).toBeLessThanOrEqual(MAX_BYTES);
    const s = decoded(bytes);
    // Willner et al. 2014: 5742 +- 35 km^3, mean radius 11.08 km
    expect(Math.abs(volume(s) - 5742)).toBeLessThan(35);
    expect(meanRadius(volume(s))).toBeCloseTo(11.08, 1);
    // the long axis points at Mars (longitude 0 and 180) and Stickney (1.0 S, 49.0 W = 311 E, IAU Gazetteer) is the
    // deepest equatorial low: a mirrored or turned model would put it elsewhere
    const prof = equatorProfile(s, 10, 12);
    const xs = [0, 1, 2].map((k) => s.position.filter((_, i) => i % 3 === k));
    expect(Math.max(...xs[0]!) - Math.min(...xs[0]!)).toBeGreaterThan(Math.max(...xs[1]!) - Math.min(...xs[1]!));
    const depth = prof.map((r, k) => r - (prof[(k + 35) % 36]! + prof[(k + 1) % 36]!) / 2);
    const k = depth.indexOf(Math.min(...depth));
    expect(k * 10).toBeGreaterThanOrEqual(290);
    expect(k * 10).toBeLessThanOrEqual(320);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(sources).toContain(e.credit);
  });
});

/** The octahedron as a Rosetta plate VRML: 0-based, "-1" ends each facet, every facet turned inward. */
const OCTA_VRML = `#VRML V2.0 utf8\r
Shape {  geometry IndexedFaceSet { coord Coordinate { point [\r
# Number of vertices and number of facets:\r
#      6     8\r
  0.2E+01 0.0E+00 0.0E+00\r
 -0.2E+01 0.0E+00 0.0E+00\r
  0.0E+00 0.2E+01 0.0E+00\r
  0.0E+00 -0.2E+01 0.0E+00\r
  0.0E+00 0.0E+00 0.2E+01\r
  0.0E+00 0.0E+00 -0.2E+01\r
] }\r
  coordIndex [\r
${["0 4 2", "2 4 1", "1 4 3", "3 4 0", "2 5 0", "1 5 2", "3 5 1", "0 5 3"].map((t) => `  ${t} -1`).join("\r\n")}\r
] }\r
`;

describe("shape models (T-165)", () => {
  it("VN-EXT-024: reads a PDS3 plate VRML and turns inward facets outward", () => {
    const s = parsePlateVrml(OCTA_VRML);
    expect(s.position.length / 3).toBe(6);
    expect(s.index.length / 3).toBe(8);
    // an octahedron of radius 2: (4/3) r^3
    expect(volume(s)).toBeCloseTo(32 / 3, 9);
    expect(() => parsePlateVrml(OCTA_VRML.replace("#      6     8", "#      6     9"))).toThrow(/facet row 9/);
    expect(() => parsePlateVrml(OCTA_VRML.replace("0 5 3 -1", "0 5 6 -1"))).toThrow(/facet row 8/);
  });

  it("VN-DOC-002, VN-EXT-024: 67P ships at true size in the Cheops frame: volume, axes, budget", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    const e = m.bodies["1000012"]!;
    const bytes = new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root)));
    expect(verifyShape(e, bytes)).toEqual([]);
    const s = decoded(bytes);
    // Jorda et al. 2016: 18.8 +- 0.3 km^3
    expect(Math.abs(volume(s) - 18.8)).toBeLessThan(0.3);
    // the frame's x is the long axis and z (the spin axis) the shortest, as Horizons' radii 2.4, 1.55, 1.2 km have it
    const span = [0, 1, 2].map((k) => {
      const v = s.position.filter((_, i) => i % 3 === k);
      return Math.max(...v) - Math.min(...v);
    });
    expect(span[0]!).toBeGreaterThan(span[1]!);
    expect(span[1]!).toBeGreaterThan(span[2]!);
    expect(span[0]!).toBeGreaterThan(4.5);
    expect(span[0]!).toBeLessThan(5.5);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(sources).toContain(e.credit);
  });
});
