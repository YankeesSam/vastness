import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import catalog from "../../data/catalog.json";
import { readModel } from "../../src/scene/spacecraft/glb";
import { CRAFT_MODELS } from "../../src/scene/spacecraft/catalog";
import { MAX_BYTES, verifyModel, type ModelManifest } from "./build";
import { readGlb, splitGlb, type Part } from "./glb";
import { cellSheets, isDefaultCube, reduce, simplify, writeGlb } from "./reduce";
import { SOURCES } from "./sources";

const root = new URL("../../", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("data/models.json", root), "utf8")) as ModelManifest;
const buffer = (b: Uint8Array): ArrayBuffer => new Uint8Array(b).buffer;

function part(position: number[], index: number[], more: Partial<Part> = {}): Part {
  return {
    position: Float32Array.from(position),
    normal: new Float32Array(position.length),
    uv: null,
    colour: new Float32Array(position.length).fill(0.5),
    index: Uint32Array.from(index),
    image: -1,
    material: "m",
    ...more,
  };
}

/** A box about the origin, 8 vertices, 12 triangles. */
function box(a: number, b: number, c: number): Part {
  const p: number[] = [];
  for (let k = 0; k < 8; k++) p.push(k & 1 ? a : -a, k & 2 ? b : -b, k & 4 ? c : -c);
  // prettier-ignore
  return part(p, [0,2,1, 1,2,3, 4,5,6, 5,7,6, 0,1,4, 1,5,4, 2,6,3, 3,6,7, 0,4,2, 2,4,6, 1,3,5, 3,7,5]);
}

describe("spacecraft model reduction (T-096)", () => {
  it("VN-CAT-006: keeps the true size, splits creases and survives the write and read", async () => {
    const r = await reduce([box(1, 2, 3)], 0.5, 1000);
    expect(r.triangles).toBe(12);
    expect(r.radiusM).toBeCloseTo(Math.hypot(1, 2, 3) / 2, 6);
    expect(r.sizeM).toEqual([1, 2, 3]);
    const m = r.meshes[0]!;
    expect(m.position.length / 3).toBe(24); // hard edges: four corners a face
    const read = readModel(buffer(writeGlb(r, new Map())));
    expect(read.scaleM).toBeCloseTo(r.radiusM, 9);
    const p = read.primitives[0]!;
    expect(p.index).toEqual(Uint16Array.from(m.index));
    expect([...p.normal.subarray(0, 3)].map(Math.abs).sort()).toEqual([0, 0, 127].sort());
    let far = 0;
    for (let k = 0; k < p.position.length; k += 4)
      far = Math.max(far, Math.hypot(p.position[k]!, p.position[k + 1]!, p.position[k + 2]!) / 32767);
    expect(far * read.scaleM).toBeCloseTo(r.radiusM, 3);
    expect([...p.colour.subarray(0, 4)]).toEqual([128, 128, 128, 255]);
  });

  it("VN-CAT-006: our writer's files are glTF the general reader understands too", async () => {
    const r = await reduce([box(1, 2, 3)], 1, 1000);
    const s = await readGlb(writeGlb(r, new Map()));
    const xs = s.parts[0]!.position.filter((_, k) => k % 3 === 2);
    expect(Math.max(...xs)).toBeCloseTo(3, 3);
    expect(s.parts[0]!.colour[0]).toBeCloseTo(0.5, 2);
  });

  it("VN-PRF-004: a dense mesh comes down to its budget", async () => {
    const n = 60;
    const position: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) position.push(i, j, 3 * Math.sin(i / 9) * Math.cos(j / 9));
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i;
        index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
      }
    const out = await simplify(position, index, 1500);
    expect(out.length / 3).toBeLessThanOrEqual(1500 * 1.1);
    expect(out.length / 3).toBeGreaterThan(300);
    expect(await simplify(position, index, 1e6)).toBe(index);
  });

  it("VN-CAT-006: leftover default cubes are found; cells become one sheet a side, facing -y", () => {
    const cube = box(0.5, 0.5, 0.5);
    expect(isDefaultCube(cube)).toBe(true);
    expect(isDefaultCube(box(0.5, 0.5, 0.6))).toBe(false);
    const cells = [1, 2, 3].flatMap((z) =>
      [-1, 1].map((s) =>
        part([0, 5, s * z, 1, 5, s * z, 1, 5, s * (z + 0.5), 0, 5, s * (z + 0.5)], [0, 1, 2, 0, 2, 3]),
      ),
    );
    const sheets = cellSheets(cells, 0.25);
    expect(sheets).toHaveLength(2);
    for (const s of sheets) {
      expect(s.index).toHaveLength(6);
      expect(s.position[1]).toBe(4.75);
      const [a, b, c] = [0, 1, 2].map((k) => s.position.subarray(3 * s.index[k]!, 3 * s.index[k]! + 3));
      // the y component of (b - a) x (c - a)
      expect((b![2]! - a![2]!) * (c![0]! - a![0]!) - (b![0]! - a![0]!) * (c![2]! - a![2]!)).toBeLessThan(0);
    }
  });
});

describe("spacecraft models (T-096)", () => {
  const models = Object.entries(manifest.models);

  it("VN-CAT-006, VN-PRF-004: each file matches the manifest, is at most 1 MB, and its size is the manifest's", () => {
    expect(models.map(([k]) => k).sort()).toEqual(SOURCES.map((s) => s.file).sort());
    expect(readdirSync(new URL("public/models/", root)).sort()).toEqual(models.map(([, e]) => e.file).sort());
    for (const [, e] of models) {
      const b = readFileSync(new URL(`public/models/${e.file}`, root));
      expect(verifyModel(e, b)).toEqual([]);
      expect(e.bytes).toBeLessThanOrEqual(MAX_BYTES);
      const m = readModel(buffer(b));
      expect(
        m.primitives.reduce((s, p) => s + p.index.length / 3, 0),
        e.file,
      ).toBe(e.triangles);
      expect(m.scaleM).toBeCloseTo(e.radius_m, 3);
      for (const p of m.primitives) expect(Math.max(...p.index)).toBeLessThan(p.position.length / 4);
      for (const im of m.images) expect(im.mime).toBe("image/webp");
      // no decoder: the only extensions are the quantized attributes and WebP
      for (const x of splitGlb(b).json.extensionsRequired)
        expect(["KHR_mesh_quantization", "EXT_texture_webp"]).toContain(x);
    }
  });

  it("VN-CAT-006: sizes agree with the published dimensions", () => {
    const widest = (k: string): number => Math.max(...manifest.models[k]!.size_m);
    expect(widest("jwst")).toBeGreaterThan(20.5); // sunshield 21.2 m long
    expect(widest("jwst")).toBeLessThan(21.5);
    expect(widest("europa-clipper")).toBeCloseTo(30.5, 1);
    expect(widest("rosetta")).toBeCloseTo(32, 0);
    expect(widest("osiris-apex")).toBeCloseTo(6.2, 1);
    // T-142 (VN-CAT-008): Earth satellites, against the catalog's published sizes
    expect(widest("iss")).toBeCloseTo(109, -1);
    expect(widest("hubble")).toBeCloseTo(13.2, 0);
    expect(widest("tdrs")).toBeCloseTo(21, 0);
  });

  it("VN-CAT-008: the Earth satellites with a NASA model; a stand-in says what it is", () => {
    const sats = catalog.objects.filter((o) => o.type === "satellite");
    const by = new Map(models.flatMap(([k, e]) => e.ids.map((id) => [id, { k, e }] as const)));
    // ISS, Hubble, GOES-18, GOES-19, TDRS-13, Landsat 9 (Landsat 8's model), NOAA-20 (Suomi NPP's)
    expect(
      sats
        .filter((o) => by.has(o.id))
        .map((o) => o.name)
        .sort(),
    ).toEqual([
      "GOES-18",
      "GOES-19",
      "Hubble Space Telescope",
      "International Space Station",
      "Landsat 9",
      "NOAA-20",
      "TDRS-13",
    ]);
    expect(by.get(-149260)!.e.note).toMatch(/Landsat 8/);
    expect(by.get(-143013)!.e.note).toMatch(/Suomi NPP/);
    expect(by.get(-125544)!.e.note).toBeUndefined();
  });

  it("VN-CAT-006: every model is for catalog spacecraft, each in one model, with unit perpendicular axes", () => {
    const all = catalog.objects.filter((o) => o.type === "spacecraft" || o.type === "satellite").map((o) => o.id);
    const craft = catalog.objects.filter((o) => o.type === "spacecraft").map((o) => o.id);
    const ids = models.flatMap(([, e]) => e.ids);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(all).toContain(id);
    expect([...CRAFT_MODELS.keys()].sort()).toEqual([...ids].sort());
    // none published with stated terms: JUICE, Lucy, Psyche, CAPSTONE keep the generic model; T-238's 13 missions
    // keep it until T-239 adds the models whose terms allow
    expect(craft.filter((id) => !ids.includes(id)).sort((a, b) => a - b)).toEqual([
      -9901491, -1176, -1023, -255, -236, -203, -202, -144, -135, -121, -111, -91, -74, -55, -49, -41, -37, -28, -20,
      -6, -2,
    ]); // T-242: the historic missions keep the generic model
    for (const [, e] of models) {
      expect(Math.hypot(...e.primary.axis)).toBe(1);
      expect(Math.hypot(...e.secondary.axis)).toBe(1);
      expect(e.primary.axis.reduce((s, x, k) => s + x * e.secondary.axis[k]!, 0)).toBeCloseTo(0, 12);
    }
  });

  it("VN-DOC-002: the sources, terms and credit are listed", () => {
    const doc = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    expect(doc).toContain("public/models");
    expect(doc).toContain("data/models.json");
    for (const [, e] of models) {
      expect(doc).toContain(`- ${e.credit}`);
      expect(e.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.url).toMatch(/^https:\/\/(raw\.githubusercontent\.com\/nasa|assets\.science\.nasa\.gov)\//);
    }
  });
});
