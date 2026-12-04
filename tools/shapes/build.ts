// T-127 (VN-EXT-024): fetches the shape models in SOURCES from the PDS Small Bodies Node (cached in .cache/shapes),
// checks each against its published volume and a known landmark, decimates it to MAX_TRIANGLES with meshoptimizer
// and writes public/shapes/<name>.glb and data/shapes.json:
//   node --experimental-strip-types --no-warnings tools/shapes/build.ts [--offline] [--check]

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import { stableStringify } from "../ephem/main.ts";
import { writeGlb } from "../models/reduce.ts";
import { PoliteClient } from "../net/polite.ts";
import {
  MAX_TRIANGLES,
  meanRadius,
  parsePlateVrml,
  parseVertexFacet,
  toReduced,
  verifyShape,
  volume,
  type Shape,
  type ShapeEntry,
  type ShapesManifest,
} from "./parse.ts";

const SBN = "https://sbnarchive.psi.edu/pds4/non_mission";

const ROSETTA_SHAPE = "https://pds-smallbodies.astro.umd.edu/holdings/ro-c-multi-5-67p-shape-v2.0/data/triplate";

export const SOURCES: Record<
  number,
  { name: string; url: string; credit: string; volumeKm3: number; format?: "vertex-facet" | "plate-vrml" }
> = {
  401: {
    name: "phobos",
    url: `${SBN}/gaskell.phobos.shape-model/data/phobos_ver64q.tab`,
    credit:
      "Phobos shape: R. W. Gaskell, Gaskell Phobos Shape Model V1.0, NASA Planetary Data System (Small Bodies Node)",
    // Willner et al. 2014 (Planetary and Space Science 102), 5742 +- 35 km^3
    volumeKm3: 5742,
  },
  // T-165: the Rosetta OSIRIS stereophotoclinometry model, 24,134 plates, in the Cheops frame the IAU 2015 rotation
  // model of 67P is defined in (NAIF pck00011)
  1000012: {
    name: "67p",
    url: `${ROSETTA_SHAPE}/spc_lam_psi/shap5/cg_spc_shap5_024k_cart.wrl`,
    credit:
      "67P shape: R. Gaskell, L. Jorda, C. Capanna, S. Hviid and P. Gutierrez, SPC SHAP5 cartesian plate model for comet 67P/C-G (RO-C-MULTI-5-67P-SHAPE-V2.0), ESA/Rosetta/OSIRIS, NASA Planetary Data System and ESA Planetary Science Archive",
    // Jorda et al. 2016 (Icarus 277): 18.8 +- 0.3 km^3
    volumeKm3: 18.8,
    format: "plate-vrml",
  },
};

const hex = (c: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as never;

async function decimate(s: Shape, target: number): Promise<Shape> {
  await MeshoptSimplifier.ready;
  const pos = Float32Array.from(s.position);
  const [idx] = MeshoptSimplifier.simplify(s.index, pos, 3, 3 * target, 0.05, ["LockBorder"]);
  // drop unused vertices
  const map = new Map<number, number>();
  const out: number[] = [];
  for (const i of idx) {
    if (!map.has(i)) map.set(i, map.size);
    out.push(map.get(i)!);
  }
  const position = new Float64Array(3 * map.size);
  for (const [o, n] of map) position.set(s.position.subarray(3 * o, 3 * o + 3), 3 * n);
  return { position, index: Uint32Array.from(out) };
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/shapes.json"), "utf8")) as ShapesManifest;
    const problems = Object.values(m.bodies).flatMap((e) =>
      verifyShape(e, readFileSync(path(`public/shapes/${e.file}`))),
    );
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`shapes: ${Object.keys(m.bodies).length} ok`);
    return;
  }
  const client = new PoliteClient({
    cacheDir: path(".cache/shapes"),
    name: "PDS SBN",
    offline: process.argv.includes("--offline"),
    budget: 10,
  });
  mkdirSync(path("public/shapes"), { recursive: true });
  const bodies: Record<string, ShapeEntry> = {};
  const retrieved: string[] = [];
  for (const [id, src] of Object.entries(SOURCES)) {
    const res = await client.get(src.url);
    retrieved.push(res.retrieved.slice(0, 10));
    const full = src.format === "plate-vrml" ? parsePlateVrml(res.body) : parseVertexFacet(res.body);
    const v0 = volume(full);
    if (Math.abs(v0 / src.volumeKm3 - 1) > 0.02)
      throw new Error(`${src.name}: volume ${v0} km^3, published ${src.volumeKm3}`);
    const shape = await decimate(full, MAX_TRIANGLES);
    const v = volume(shape);
    if (Math.abs(v / v0 - 1) > 0.01) throw new Error(`${src.name}: decimated volume ${v} vs ${v0} km^3`);
    const catalog = JSON.parse(readFileSync(path("data/catalog.json"), "utf8")) as {
      objects: { id: number; colour?: string }[];
    };
    const colour = catalog.objects.find((o) => o.id === Number(id))?.colour ?? "#808080";
    const bytes = writeGlb(toReduced(shape, hex(colour)), new Map());
    const e: ShapeEntry = {
      name: src.name,
      file: `${src.name}.glb`,
      url: src.url,
      credit: src.credit,
      sourceVertices: full.position.length / 3,
      sourceTriangles: full.index.length / 3,
      triangles: shape.index.length / 3,
      volumeKm3: Math.round(v * 10) / 10,
      meanRadiusKm: Math.round(meanRadius(v) * 1000) / 1000,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    };
    const problems = verifyShape(e, bytes);
    if (problems.length) throw new Error(problems.join("; "));
    writeFileSync(path(`public/shapes/${e.file}`), bytes);
    bodies[id] = e;
    console.log(
      `${src.name}: ${e.sourceTriangles} -> ${e.triangles} triangles, ${v0.toFixed(1)} -> ${v.toFixed(1)} km^3, ${e.bytes} B`,
    );
  }
  const manifest: ShapesManifest = {
    source: `PDS Small Bodies Node vertex-facet shape models (${SBN}), decimated with meshoptimizer`,
    retrieved: retrieved.sort().at(-1) ?? "",
    bodies,
  };
  writeFileSync(path("data/shapes.json"), stableStringify(manifest));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
