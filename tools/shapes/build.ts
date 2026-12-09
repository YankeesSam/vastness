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
  checkAgainstRadii,
  gridSense,
  MAX_TRIANGLES,
  meanRadius,
  parsePlateTable,
  parsePlateVrml,
  parseRadiusGrid,
  parseVertexFacet,
  surfaceRadius,
  toReduced,
  verifyShape,
  volume,
  type Shape,
  type ShapeEntry,
  type ShapesManifest,
} from "./parse.ts";
import { parseDsk } from "./dsk.ts";

const SBN = "https://sbnarchive.psi.edu/pds4/non_mission";

const ROSETTA_SHAPE = "https://pds-smallbodies.astro.umd.edu/holdings/ro-c-multi-5-67p-shape-v2.0/data/triplate";

const TEMPEL1_SHAPE = "https://pds-smallbodies.astro.umd.edu/holdings/dif-c-hriv_its_mri-5-tempel1-shape-v2.0/data";

const STOOKE = "https://sbnarchive.psi.edu/pds4/non_mission/small_bodies.stooke.shape-models/data";
const CASSINI = "https://sbnarchive.psi.edu/pds4/cassini/saturn_satellite_shape_models_V1_0/data";

export interface ShapeSource {
  name: string;
  url: string;
  credit: string;
  /** A published volume, km^3, the source's within 2 percent; or (T-168) the IAU radii Horizons uses (checkAgainstRadii). */
  volumeKm3?: number;
  /** T-191: the published volume's own relative uncertainty where it is wider than 2 percent. */
  volumeTolerance?: number;
  radii?: [number, number, number];
  format?: "vertex-facet" | "plate-vrml" | "plate-table" | "grid-west" | "grid-thomas" | "dsk";
}

/** T-187: NAIF's Dawn kernels (DSK shape models). */
const NAIF_DAWN_DSK = "https://naif.jpl.nasa.gov/pub/naif/DAWN/kernels/dsk";

/** T-190..T-192: NAIF's generic asteroid DSKs, OSIRIS-REx's, and Hayabusa2's on JAXA DARTS. */
const NAIF_ASTEROID_DSK = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/dsk/asteroids";
const NAIF_ORX_DSK = "https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/dsk";
const DARTS_HYB2_DSK = "https://data.darts.isas.jaxa.jp/pub/pds4/data/hyb2/hyb2_spice/spice_kernels/dsk";
/** Published volumes, km^3: see each source's comment for the paper. */
// Eros: Yeomans et al. 2000 (Science 289, 2085), mass 6.687e18 g at bulk density 2.67 g/cm^3. Itokawa: Abe et al.
// 2006 (Science 312, 1344), (1.84 +- 0.09) x 10^7 m^3. Bennu: Barnouin et al. 2019 (Nature Geoscience 12, 247).
// Ryugu: Watanabe et al. 2019 (Science 364, 268).
const EROS_VOLUME_KM3 = 6.687e18 / 2.67 / 1e15;
const ITOKAWA_VOLUME_KM3 = 0.0184;
const BENNU_VOLUME_KM3 = 0.0615;
const RYUGU_VOLUME_KM3 = 0.377;

const THOMAS = "https://sbnarchive.psi.edu/pds4/non_mission/ast-sat.thomas.shape-models_V1_0/data";
/** T-136 (D-022): Thomas's Phobos grid, read against Gaskell's Phobos to show the collection's longitude sense. */
const THOMAS_PHOBOS = `${THOMAS}/m1phobos.tab`;

const stooke = (name: string, file: string, cite: string, radii: [number, number, number], note = ""): ShapeSource => ({
  name: name.toLowerCase(),
  url: `${STOOKE}/${file}.tab`,
  credit: `${name} shape: P. J. Stooke, ${cite}${note}, Stooke Small Bodies Shape Models, NASA Planetary Data System (Small Bodies Node)`,
  radii,
  format: "grid-west",
});

const thomas = (name: string, radii: [number, number, number]): ShapeSource => ({
  name: name.toLowerCase(),
  url: `${CASSINI}/${name.toLowerCase()}_30k_plt.tab`,
  credit: `${name} shape: P. C. Thomas, Saturn Small Moon Shape Models V1.0 (Cassini ISS), NASA Planetary Data System (Small Bodies Node)`,
  radii,
  format: "plate-table",
});

export const SOURCES: Record<number, ShapeSource> = {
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
  // T-166: the Deep Impact and Stardust NExT model of Thomas et al. 2013 (Icarus 222), 32,040 plates, its +z the pole
  // 255, +64.5 and its prime meridian through the 350 m crater west of the impact site: the frame of the IAU 2015
  // model data/rotation.json takes from pck00011. Thomas et al. 2013: mean radius 2.83 +- 0.1 km.
  1000093: {
    name: "tempel1",
    url: `${TEMPEL1_SHAPE}/tempel1_2012_cart.wrl`,
    credit:
      "9P/Tempel 1 shape: T. L. Farnham and P. C. Thomas, Plate Shape Model of Comet 9P/Tempel 1 V2.0 (DIF-C-HRIV/ITS/MRI-5-TEMPEL1-SHAPE-V2.0, from Deep Impact and Stardust NExT images; Thomas et al. 2013), NASA Planetary Data System (Small Bodies Node)",
    volumeKm3: (4 / 3) * Math.PI * 2.83 ** 3,
    volumeTolerance: 1.03 ** 3 - 1 + 0.02,
    format: "plate-vrml",
  },
  // T-136: Thomas's 5-degree Deimos grid ("latitude longitude radius"); its labels say "planetocentric" only, so the
  // build reads his Phobos grid both ways against Gaskell's Phobos and takes the sense that matches (west, D-022)
  402: {
    name: "deimos",
    url: `${THOMAS}/m2deimos.tab`,
    credit:
      "Deimos shape: P. C. Thomas, Ast-Sat Thomas Shape Models V1.0 (Thomas 1993, Icarus 105, from Viking images), NASA Planetary Data System (Small Bodies Node)",
    radii: [7.8, 6.0, 5.1],
    format: "grid-thomas",
  },
  // T-168 (VN-EXT-024): the small moons. Radii are the IAU ones Horizons lists (testdata/horizons/rotation-<id>.json).
  // Stooke's grids give longitude west for satellites, as their labels state; Thebe's is fit to Galileo images, the
  // others to Voyager's. Saturn's four from Cassini (P. Thomas), in the frame with +x toward Saturn and +z the pole.
  505: stooke(
    "Amalthea",
    "j5amalthea",
    "The Geology of Amalthea, Earth, Moon and Planets 64 (1994), corrected",
    [125, 73, 64],
  ),
  514: stooke("Thebe", "j14thebe", "from Galileo images oriented by P. Thomas", [58, 49, 42]),
  609: {
    name: "phoebe",
    url: `${SBN}/gaskell.phoebe.shape-model/data/phoebe_ver64q.tab`,
    credit:
      "Phoebe shape: R. W. Gaskell, Gaskell Phoebe Shape Model V1.0 (Cassini ISS), NASA Planetary Data System (Small Bodies Node)",
    radii: [109.4, 108.5, 101.8],
  },
  610: thomas("Janus", [101.7, 93.0, 76.3]),
  611: thomas("Epimetheus", [64.9, 57.3, 53.0]),
  616: thomas("Prometheus", [68.2, 41.6, 28.2]),
  617: thomas("Pandora", [52.2, 40.8, 31.5]),
  807: stooke(
    "Larissa",
    "n7larissa",
    "The Surfaces of Larissa and Proteus, Earth, Moon and Planets 65 (1994)",
    [96, 96, 96],
    " (fit to one Voyager 2 image)",
  ),
  // T-187: the Dawn gravity team's stereophotoclinometry model (R. S. Park, delivered 2022-12-07), 196,608 plates,
  // in IAU_VESTA as dawn_vesta_grv221108_v1.tpc turns it: the kernel data/rotation.json takes Vesta's rotation from
  // (T-168), so shape and rotation share the meridian. Konopliv et al. 2014 (Icarus 240): 74.97e6 km^3.
  20000004: {
    name: "vesta",
    url: `${NAIF_DAWN_DSK}/dawn_vesta_grv_icq0128_v1.bds`,
    credit:
      "Vesta shape: R. S. Park and the Dawn gravity science team, Dawn Vesta SPC shape model (DAWN_GRAV_SPC_0128ICQ_V1, from Dawn Framing Camera images), NASA/JPL-Caltech, NAIF SPICE DSK",
    volumeKm3: 74.97e6,
    format: "dsk",
  },
  // T-190: Gaskell's NEAR MSI model (Q=64, 49,152 plates) in EROS_FIXED, the frame of pck00011's Eros model.
  20000433: {
    name: "eros",
    url: `${NAIF_ASTEROID_DSK}/eros/near-a-msi-5-erosshape-v1_0_64q.bds`,
    credit:
      "Eros shape: R. W. Gaskell, Gaskell Eros Shape Model V1.0 (NEAR-A-MSI-5-EROSSHAPE-V1.0, from NEAR MSI images), NASA Planetary Data System, NAIF SPICE DSK",
    volumeKm3: EROS_VOLUME_KM3,
    format: "dsk",
  },
  // T-191: Gaskell's Hayabusa AMICA model (Q=64), the frame of pck00011's Itokawa model.
  20025143: {
    name: "itokawa",
    url: `${NAIF_ASTEROID_DSK}/itokawa/hay_a_amica_5_itokawashape_v1_0_64q.bds`,
    credit:
      "Itokawa shape: R. Gaskell, J. Saito, M. Ishiguro, T. Kubota, T. Hashimoto, N. Hirata, S. Abe, O. Barnouin-Jha and D. Scheeres, Gaskell Itokawa Shape Model V1.0 (HAY-A-AMICA-5-ITOKAWASHAPE-V1.0, from Hayabusa AMICA images), NASA Planetary Data System, NAIF SPICE DSK",
    volumeKm3: ITOKAWA_VOLUME_KM3,
    volumeTolerance: 0.09 / 1.84,
    format: "dsk",
  },
  // T-192: the OSIRIS-REx Altimetry Working Group's global model v021 at 12.6 m, in IAU_BENNU (turned by bennu_v16.tpc, as Horizons).
  20101955: {
    name: "bennu",
    url: `${NAIF_ORX_DSK}/bennu_g_12600mm_alt_obj_0000n00000_v021.bds`,
    credit:
      "Bennu shape: the OSIRIS-REx Altimetry Working Group, global shape model v021 (12.6 m, from OSIRIS-REx OLA and OCAMS data), NASA/Goddard/University of Arizona, NAIF SPICE DSK",
    volumeKm3: BENNU_VOLUME_KM3,
    format: "dsk",
  },
  // T-192: the Hayabusa2 shape model team's SPC model v20200323 (49k plates), the basis of ryugu_v10.tpc's pole.
  20162173: {
    name: "ryugu",
    url: `${DARTS_HYB2_DSK}/ryugu_shape_spc_49k_v20200323.bds`,
    credit:
      "Ryugu shape: the Hayabusa2 shape model team (N. Hirata et al.), SPC shape model v20200323 (from Hayabusa2 ONC images), ISAS/JAXA, DARTS Hayabusa2 SPICE archive",
    volumeKm3: RYUGU_VOLUME_KM3,
    format: "dsk",
  },
  808: stooke(
    "Proteus",
    "n8proteus",
    "The Surfaces of Larissa and Proteus, Earth, Moon and Planets 65 (1994)",
    [218, 208, 201],
  ),
};

/** T-187: a base64 DSK body (the cache keeps binaries as base64), checked to be the body asked for. */
function dskShape(base64: string, id: number): Shape {
  const s = parseDsk(new Uint8Array(Buffer.from(base64, "base64")));
  const naif = id > 20_000_000 ? id - 18_000_000 : id; // SPK 20000004 is NAIF 2000004
  if (s.centre !== naif) throw new Error(`DSK centre ${s.centre}, expected ${naif}`);
  return { position: s.position, index: s.index };
}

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

/** The sense of Thomas's grids: his Phobos against Gaskell's, which must agree clearly one way (D-022). */
async function thomasSense(client: PoliteClient): Promise<"west" | "east"> {
  const reference = parseVertexFacet((await client.get(SOURCES[401]!.url)).body);
  const { sense, rms } = gridSense((await client.get(THOMAS_PHOBOS)).body, "lat-lon", reference);
  const other = sense === "west" ? rms.east : rms.west;
  if (rms[sense] > other / 2)
    throw new Error(
      `Thomas grids: Phobos fits ${rms.west.toFixed(3)} km west, ${rms.east.toFixed(3)} km east: unclear`,
    );
  console.log(
    `Thomas grids: ${sense} (Phobos against Gaskell's: ${rms[sense].toFixed(3)} km, the other way ${other.toFixed(3)} km)`,
  );
  return sense;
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
    budget: 20,
  });
  mkdirSync(path("public/shapes"), { recursive: true });
  const bodies: Record<string, ShapeEntry> = {};
  const retrieved: string[] = [];
  for (const [id, src] of Object.entries(SOURCES)) {
    const res = await client.get(src.url, {}, src.format === "dsk");
    retrieved.push(res.retrieved.slice(0, 10));
    const full =
      src.format === "dsk"
        ? dskShape(res.body, Number(id))
        : src.format === "plate-vrml"
          ? parsePlateVrml(res.body)
          : src.format === "plate-table"
            ? parsePlateTable(res.body)
            : src.format === "grid-west"
              ? parseRadiusGrid(res.body, "west")
              : src.format === "grid-thomas"
                ? parseRadiusGrid(res.body, await thomasSense(client), "lat-lon")
                : parseVertexFacet(res.body);
    const v0 = volume(full);
    if (src.volumeKm3 !== undefined && Math.abs(v0 / src.volumeKm3 - 1) > (src.volumeTolerance ?? 0.02))
      throw new Error(`${src.name}: volume ${v0} km^3, published ${src.volumeKm3}`);
    const off = src.radii ? checkAgainstRadii(full, src.radii) : [];
    if (off.length) throw new Error(`${src.name}: ${off.join("; ")}`);
    // meshoptimizer asserts on a target above the source (the 5-degree grids have 5,040 triangles)
    const shape = full.index.length / 3 > MAX_TRIANGLES ? await decimate(full, MAX_TRIANGLES) : full;
    const v = volume(shape);
    if (Math.abs(v / v0 - 1) > 0.01) throw new Error(`${src.name}: decimated volume ${v} vs ${v0} km^3`);
    const catalog = JSON.parse(readFileSync(path("data/catalog.json"), "utf8")) as {
      objects: { id: number; colour?: string }[];
    };
    const colour = catalog.objects.find((o) => o.id === Number(id))?.colour ?? "#808080";
    const bytes = writeGlb(toReduced(shape, hex(colour)), new Map());
    // T-189: the radius under each landing site on this body, on the mesh as shipped
    const sites = (
      JSON.parse(readFileSync(path("data/landings.json"), "utf8")) as {
        sites: { id: number; body: number; lat: number; lon: number }[];
      }
    ).sites.filter((s) => s.body === Number(id));
    const sitesKm = sites.length
      ? Object.fromEntries(sites.map((s) => [String(s.id), Math.round(surfaceRadius(shape, s.lat, s.lon) * 1e4) / 1e4]))
      : undefined;
    const e: ShapeEntry = {
      name: src.name,
      file: `${src.name}.glb`,
      url: src.url,
      credit: src.credit,
      sourceVertices: full.position.length / 3,
      sourceTriangles: full.index.length / 3,
      triangles: shape.index.length / 3,
      volumeKm3: v >= 10 ? Math.round(v * 10) / 10 : Number(v.toPrecision(4)),
      meanRadiusKm: Math.round(meanRadius(v) * 1000) / 1000,
      ...(sitesKm ? { sitesKm } : {}),
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    };
    const problems = verifyShape(e, bytes);
    if (problems.length) throw new Error(problems.join("; "));
    writeFileSync(path(`public/shapes/${e.file}`), bytes);
    bodies[id] = e;
    console.log(
      `${src.name}: ${e.sourceTriangles} -> ${e.triangles} triangles, ${v0.toPrecision(5)} -> ${v.toPrecision(5)} km^3, ${e.bytes} B`,
    );
  }
  const manifest: ShapesManifest = {
    source: `PDS Small Bodies Node shape models (vertex-facet and plate models, radius grids; ${SBN}), decimated with meshoptimizer`,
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
