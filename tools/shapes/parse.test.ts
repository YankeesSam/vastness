import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readModel } from "../../src/scene/spacecraft/glb";
import { writeGlb } from "../models/reduce.ts";
import {
  equatorProfile,
  MAX_BYTES,
  MAX_TRIANGLES,
  meanRadius,
  checkAgainstRadii,
  gridSense,
  parsePlateTable,
  parsePlateVrml,
  parseRadiusGrid,
  parseVertexFacet,
  surfaceRadius,
  toReduced,
  verifyShape,
  volume,
  type Shape,
  type ShapesManifest,
} from "./parse.ts";
import { parseDsk } from "./dsk.ts";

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

  it("VN-EXT-024: a plate VRML vertex row may end in a comment (Tempel 1's derivation flag, T-166)", () => {
    // tempel1_2012_cart.wrl: "   0.0000   0.0000  -2.1632    #  1", the flag 1..3 (control points, limb, loose)
    const flagged = OCTA_VRML.replace(/^( +-?0\.\dE\+0\d -?0\.\dE\+0\d -?0\.\dE\+0\d)\r$/gm, "$1    #  2\r");
    expect(flagged).not.toBe(OCTA_VRML);
    const s = parsePlateVrml(flagged);
    expect(s.position.length / 3).toBe(6);
    expect(volume(s)).toBeCloseTo(32 / 3, 9);
    expect(() => parsePlateVrml(flagged.replace("0.2E+01 0.0E+00 0.0E+00", "0.2E+01 0.0E+00"))).toThrow(/vertex row 1/);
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

  it("VN-DOC-002, VN-EXT-024: 9P/Tempel 1 ships at true size in the frame of its IAU 2015 model (T-166)", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    const e = m.bodies["1000093"]!;
    expect(e).toBeDefined();
    expect(e.sourceTriangles).toBe(32040); // tempel1_2012_cart.lbl PLATE_TABLE ROWS
    const bytes = new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root)));
    expect(verifyShape(e, bytes)).toEqual([]);
    const s = decoded(bytes);
    // Thomas et al. 2013 (Icarus 222): mean radius 2.83 +- 0.1 km
    expect(Math.abs(meanRadius(volume(s)) - 2.83)).toBeLessThan(0.1);
    // the source's extents (tempel1_2012_cart.wrl), km: x -3.6246..3.1985 the long axis, y -2.6972..2.9492, and z, the
    // spin pole (255, +64.5), -2.3676..2.6732 the shortest; z stays up through the glTF's y-up
    const range = (k: number) => {
      const v = s.position.filter((_, i) => i % 3 === k);
      return [Math.min(...v), Math.max(...v)];
    };
    const source = [
      [-3.6246, 3.1985],
      [-2.6972, 2.9492],
      [-2.3676, 2.6732],
    ];
    for (const k of [0, 1, 2])
      for (const j of [0, 1]) expect(Math.abs(range(k)[j]! - source[k]![j]!)).toBeLessThan(0.05);
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(sources).toContain(e.credit);
  });

  it("VN-EXT-024: a 5-degree radius grid (Stooke, Thomas) becomes a closed mesh; west longitudes turn east (T-168)", () => {
    // a sphere of 10 km with one bump of 12 km at 0 N, 90 W (= 270 E), rows "lon lat radius" with lon 0..360
    const rows: string[] = [];
    for (let lon = 0; lon <= 360; lon += 5)
      for (let lat = -90; lat <= 90; lat += 5) rows.push(`${lon} ${lat} ${lon === 90 && lat === 0 ? 12 : 10}`);
    const west = parseRadiusGrid(rows.join("\r\n"), "west");
    expect(west.position.length / 3).toBe(72 * 35 + 2);
    expect(west.index.length / 3).toBe(2 * 72 * 35);
    // closed and outward: the volume of a sphere of 10 km within the inscribed polyhedron's shortfall
    const v = volume(west);
    expect(v).toBeGreaterThan(0.98 * (4 / 3) * Math.PI * 1000);
    expect(v).toBeLessThan((4 / 3) * Math.PI * 1000 * 1.01);
    // every triangle faces outward, the polar caps too
    const p = west.position;
    for (let t = 0; t < west.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * west.index[t + k]!) as [number, number, number];
      const u = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!);
      const w = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!);
      const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
      expect(
        n[0]! * (p[a]! + p[b]! + p[c]!) +
          n[1]! * (p[a + 1]! + p[b + 1]! + p[c + 1]!) +
          n[2]! * (p[a + 2]! + p[b + 2]! + p[c + 2]!),
      ).toBeGreaterThan(0);
    }
    const bump = (s: Shape) => {
      for (let i = 0; i < s.position.length; i += 3)
        if (Math.hypot(s.position[i]!, s.position[i + 1]!, s.position[i + 2]!) > 11)
          return [...s.position.subarray(i, i + 3)].map((x) => Math.round(x * 1e6) / 1e6 + 0);
      return null;
    };
    // body-fixed x toward 0, y toward 90 E: 90 W is -y
    expect(bump(west)).toEqual([0, -12, 0]);
    expect(bump(parseRadiusGrid(rows.join("\n"), "east"))).toEqual([0, 12, 0]);
    expect(() => parseRadiusGrid(rows.filter((_, k) => k !== 100).join("\n"), "east")).toThrow(/grid/);
  });

  it("VN-EXT-024: reads a PDS4 plate table (Cassini small moons), 1-based, and turns inward plates outward (T-168)", () => {
    const rows = OCTA.trim().split("\n");
    const verts = rows.slice(1, 7).map((l) => l.split(" ").slice(1).join(" "));
    // the plates wound the other way: inward
    const plates = rows.slice(7).map((l) => {
      const [, a, b, c] = l.split(" ");
      return `${a} ${c} ${b}`;
    });
    const s = parsePlateTable(["    6    8", ...verts, ...plates].join("\r\n"));
    expect(volume(s)).toBeCloseTo((4 / 3) * 8, 9);
    expect(s.index[0]).toBe(0);
    expect(() => parsePlateTable(["6 8", ...verts, ...plates.slice(1)].join("\n"))).toThrow(/does not match/);
    expect(() => parsePlateTable(["6 8", ...verts, ...plates.slice(1), "1 2 7"].join("\n"))).toThrow(/bad plate/);
    // Janus's table counts from 0
    const zero = plates.map((l) =>
      l
        .split(" ")
        .map((x) => Number(x) - 1)
        .join(" "),
    );
    expect(parsePlateTable(["6 8", ...verts, ...zero].join("\n")).index).toEqual(s.index);
    expect(() => parsePlateTable(["6 8", ...verts, ...zero.slice(1), "0 1 6"].join("\n"))).toThrow(/bad plate/);
  });

  it("VN-EXT-024: a shape is checked against the IAU radii: size, and the long axis on the prime meridian (T-168)", () => {
    // an ellipsoid 30 x 20 x 15 km as a 5-degree grid, long axis toward 0 E; and the same turned 90 degrees
    const grid = (turn: number) => {
      const rows: string[] = [];
      for (let lon = 0; lon <= 360; lon += 5)
        for (let lat = -90; lat <= 90; lat += 5) {
          const [cl, sl] = [Math.cos(((lon + turn) * Math.PI) / 180), Math.sin(((lon + turn) * Math.PI) / 180)];
          const [cb, sb] = [Math.cos((lat * Math.PI) / 180), Math.sin((lat * Math.PI) / 180)];
          rows.push(`${lon} ${lat} ${1 / Math.hypot((cb * cl) / 30, (cb * sl) / 20, sb / 15)}`);
        }
      return parseRadiusGrid(rows.join("\n"), "east");
    };
    expect(checkAgainstRadii(grid(0), [30, 20, 15])).toEqual([]);
    expect(checkAgainstRadii(grid(90), [30, 20, 15])).toEqual([expect.stringMatching(/long axis/)]);
    expect(checkAgainstRadii(grid(0), [36, 24, 18])).toEqual([expect.stringMatching(/mean radius/)]);
    // a round equator is not tested for its axis
    expect(checkAgainstRadii(grid(90), [26, 25, 13.85])).toEqual([]);
  });

  it("VN-EXT-024: reads the PDS4 vertex-facet layout, each count above its own rows (Gaskell Phoebe, T-168)", () => {
    const rows = OCTA.trim().split("\n");
    const s = parseVertexFacet(["6", ...rows.slice(1, 7), "8", ...rows.slice(7)].join("\r\n"));
    expect(volume(s)).toBeCloseTo((4 / 3) * 8, 9);
    expect(() => parseVertexFacet(["6", ...rows.slice(1, 7), "9", ...rows.slice(7)].join("\n"))).toThrow(
      /vertex-facet/,
    );
  });

  it("VN-DOC-002, VN-EXT-024: the small moons ship at the IAU size, long axis on the prime meridian (T-168)", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    // T-136: Deimos too, its sense from Thomas's Phobos against Gaskell's (D-022)
    const moons = [402, 505, 514, 609, 610, 611, 616, 617, 807, 808];
    for (const id of moons) {
      const e = m.bodies[String(id)]!;
      const bytes = new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root)));
      expect(verifyShape(e, bytes)).toEqual([]);
      // the radii Horizons lists for the body (F1)
      const fixture = JSON.parse(readFileSync(new URL(`testdata/horizons/rotation-${id}.json`, root), "utf8")) as {
        result: string;
      };
      const r = /Target radii\s*:\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(fixture.result)!.slice(1).map(Number);
      expect(checkAgainstRadii(decoded(bytes), r as [number, number, number]), e.name).toEqual([]);
      expect(sources).toContain(e.credit);
    }
  });

  it("VN-EXT-024, D-022: a grid's longitude sense is the one that matches a reference shape of the body (T-136)", () => {
    // a lopsided body: 10 km with a 13 km bulge toward 60 E, as a reference mesh (east grid) and as a "lat lon r" grid
    // written west-positive
    const r = (eastLon: number, lat: number) =>
      10 + 3 * Math.max(0, Math.cos(((eastLon - 60) * Math.PI) / 180)) ** 4 * Math.cos((lat * Math.PI) / 180);
    const rows = (sense: "west" | "east") => {
      const out: string[] = [];
      for (let lon = 0; lon <= 360; lon += 5)
        for (let lat = -90; lat <= 90; lat += 5)
          out.push(`${lat} ${lon} ${r(sense === "west" ? 360 - lon : lon, lat)}`);
      return out.join("\n");
    };
    const reference = parseRadiusGrid(rows("east"), "east", "lat-lon");
    const w = gridSense(rows("west"), "lat-lon", reference);
    expect(w.sense).toBe("west");
    expect(w.rms.west).toBeLessThan(1e-9);
    expect(w.rms.east).toBeGreaterThan(0.5);
    expect(gridSense(rows("east"), "lat-lon", reference).sense).toBe("east");
  });
});

/**
 * T-187: a DAS/DSK file built by hand in the NAIF layout (tools/shapes/dsk.ts): file record, one comment record, a
 * directory record, then clusters in the order given (kinds 2 double, 3 int); ints may be split over two clusters
 * so the signed cluster steps (+1, -1) and the address walk are exercised.
 */
function buildDsk(doubles: number[], ints: number[], order: [2 | 3, number][]): Uint8Array {
  const R = 1024;
  const records = 3 + order.reduce((s, [, n]) => s + n, 0);
  const b = new Uint8Array(R * records);
  const v = new DataView(b.buffer);
  const put = (at: number, s: string): void => [...s].forEach((c, i) => (b[at + i] = c.charCodeAt(0)));
  put(0, "DAS/DSK ");
  put(8, "test.bds");
  v.setInt32(76, 1, true); // one comment record
  put(84, "LTL-IEEE");
  const dir = 2 * R;
  v.setInt32(dir + 4 * 8, order[0]![0], true);
  order.forEach(([kind, n], i) => {
    const step = i === 0 ? 1 : (kind - order[i - 1]![0] + 3) % 3 === 1 ? 1 : -1;
    v.setInt32(dir + 4 * (9 + i), step * n, true);
  });
  let rec = 3;
  let di = 0;
  let ii = 0;
  for (const [kind, n] of order) {
    const per = kind === 2 ? 128 : 256;
    for (let k = 0; k < n * per; k++) {
      const at = rec * R + k * (kind === 2 ? 8 : 4);
      if (kind === 2 && di < doubles.length) v.setFloat64(at, doubles[di++]!, true);
      if (kind === 3 && ii < ints.length) v.setInt32(at, ints[ii++]!, true);
    }
    rec += n;
  }
  return b;
}

/** OCTA as a DSK type 2 segment of Vesta (centre 2000004, frame 10099, surface 20101). */
function octaDsk(order: [2 | 3, number][], plateOverride?: number): Uint8Array {
  const s = parseVertexFacet(OCTA);
  const descriptor = [20101, 2000004, 1, 2, 10099, 1, ...new Array<number>(18).fill(0)];
  const doubles = [...descriptor, ...new Array<number>(10).fill(0), ...s.position];
  const plates = [...s.index].map((i) => i + 1);
  if (plateOverride !== undefined) plates[5] = plateOverride;
  // DLA: format word, first and last descriptor at 4; descriptor: no neighbours, int base 11, double base 0
  const ints = [1000000, 4, 4, -1, -1, 11, 10 + plates.length, 0, doubles.length, 0, 0];
  ints.push(6, 8, 0, 0, 0, 0, 0, 0, 0, 0, ...plates);
  return buildDsk(doubles, ints, order);
}

describe("shape models (T-187)", () => {
  it("VN-EXT-024: reads a NAIF DSK type 2 plate model through the DAS clusters and DLA segment", () => {
    const want = parseVertexFacet(OCTA);
    // ints split over two clusters around a double cluster: steps +1 (double -> int), -1 (int -> double), +1
    for (const order of [
      [
        [2, 1],
        [3, 1],
      ],
      [
        [3, 1],
        [2, 1],
      ],
    ] as [2 | 3, number][][]) {
      const s = parseDsk(octaDsk(order));
      expect([...s.position]).toEqual([...want.position]);
      expect([...s.index]).toEqual([...want.index]);
      expect(s).toMatchObject({ centre: 2000004, frame: 10099, surface: 20101 });
      expect(volume(s)).toBeCloseTo((4 / 3) * 8, 10);
    }
    expect(() =>
      parseDsk(
        octaDsk(
          [
            [2, 1],
            [3, 1],
          ],
          7,
        ),
      ),
    ).toThrow(/plate 2 names vertex 7 of 6/);
    const bad = octaDsk([
      [2, 1],
      [3, 1],
    ]);
    bad[84] = "B".charCodeAt(0);
    expect(() => parseDsk(bad)).toThrow(/only LTL-IEEE/);
  });

  it("VN-EXT-024: a DSK whose ints straddle two int clusters reads the same", () => {
    const s = parseVertexFacet(OCTA);
    const descriptor = [20101, 2000004, 1, 2, 10099, 1, ...new Array<number>(18).fill(0)];
    const doubles = [...descriptor, ...new Array<number>(10).fill(0), ...s.position];
    const plates = [...s.index].map((i) => i + 1);
    // DLA (11 ints), padding, the segment header (10), the plates: with 230 ints of padding the plates run from
    // int 252 to 275, across the end of the first int cluster (256 ints)
    const pad = new Array<number>(230).fill(0);
    const dla = [1000000, 4, 4, -1, -1, 11 + pad.length, 0, 0, doubles.length, 0, 0];
    const all = [...dla, ...pad, 6, 8, 0, 0, 0, 0, 0, 0, 0, 0, ...plates];
    const bytes = buildDsk(doubles, all, [
      [3, 1],
      [2, 1],
      [3, 1],
    ]);
    const r = parseDsk(bytes);
    expect([...r.index]).toEqual([...s.index]);
  });

  it("VN-DOC-002, VN-EXT-024: Vesta ships at its Dawn volume in the IAU_VESTA frame (T-187)", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    const e = m.bodies["20000004"]!;
    const bytes = new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root)));
    expect(verifyShape(e, bytes)).toEqual([]);
    expect(e.url).toMatch(/^https:\/\/naif\.jpl\.nasa\.gov\/.*dawn_vesta_grv_icq\d+_v1\.bds$/);
    // Konopliv et al. 2014 (Icarus 240): 74.97e6 km^3 from the Dawn shape
    expect(Math.abs(e.volumeKm3 / 74.97e6 - 1)).toBeLessThan(0.02);
    const fixture = JSON.parse(readFileSync(new URL("testdata/horizons/rotation-20000004.json", root), "utf8")) as {
      result: string;
    };
    const r = /Target radii\s*:\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(fixture.result)!.slice(1).map(Number);
    expect(checkAgainstRadii(decoded(bytes), r as [number, number, number])).toEqual([]);
    expect(readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8")).toContain(e.credit);
    const catalog = JSON.parse(readFileSync(new URL("data/catalog.json", root), "utf8")) as {
      objects: { id: number; radius_km?: number }[];
    };
    // the catalogue's mean radius is the shape's (volume-equivalent sphere)
    expect(catalog.objects.find((o) => o.id === 20000004)!.radius_km).toBeCloseTo(e.meanRadiusKm, 0);
  });
});

describe("landing sites on shapes (T-189)", () => {
  it("VN-EXT-029: the surface radius along a latitude and east longitude is where the ray from the centre leaves the mesh", () => {
    const o = parseVertexFacet(OCTA);
    expect(surfaceRadius(o, 0, 0)).toBeCloseTo(2, 9);
    expect(surfaceRadius(o, 90, 0)).toBeCloseTo(2, 9);
    expect(surfaceRadius(o, 0, -90)).toBeCloseTo(2, 9);
    // on the face x + y + z = 2 the ray at 45 E on the equator meets x + y = 2
    expect(surfaceRadius(o, 0, 45)).toBeCloseTo(Math.SQRT2, 9);
    // the centre of the face (1, 1, 1) x 2/3
    expect(surfaceRadius(o, Math.atan(1 / Math.SQRT2) / (Math.PI / 180), 45)).toBeCloseTo(2 / Math.sqrt(3), 9);
  });

  it("VN-EXT-029, VN-SCN-009: each site on a shaped body has the radius of the shipped mesh under it", () => {
    if (!existsSync(new URL("data/shapes.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/shapes.json", root), "utf8")) as ShapesManifest;
    const landings = JSON.parse(readFileSync(new URL("data/landings.json", root), "utf8")) as {
      sites: { id: number; body: number; lat: number; lon: number; name: string }[];
    };
    let n = 0;
    for (const site of landings.sites) {
      const e = m.bodies[String(site.body)];
      if (!e) continue;
      const r = e.sitesKm?.[String(site.id)];
      expect(r, site.name).toBeDefined();
      const s = decoded(new Uint8Array(readFileSync(new URL(`public/shapes/${e.file}`, root))));
      // the glTF holds 16-bit positions: about 0.1 m on 67P
      expect(Math.abs(surfaceRadius(s, site.lat, site.lon) - r!), site.name).toBeLessThan(0.001 * e.meanRadiusKm);
      n++;
    }
    expect(n).toBeGreaterThan(0);
    // Philae at Abydos: Heinisch et al. 2017 put it at (2.45, -0.07, -0.34) km in the Cheops frame, 2.475 km out
    expect(Math.abs(m.bodies["1000012"]!.sitesKm!["8000049"]! - 2.475)).toBeLessThan(0.1);
  });
});
