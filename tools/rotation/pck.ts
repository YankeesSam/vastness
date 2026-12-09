// T-126 (VN-EXT-023, VN-SCN-009): the IAU WGCCRE 2015 rotation models of the moons, read from NAIF's text PCK
// pck00011.tpc (Archinal et al. 2018 as NAIF transcribed it) into data/rotation.json's form. Pure parser; main()
// fetches the kernel once (polite client, cached in .cache/naif) and merges the moons into data/rotation.json,
// leaving the planets' models as they are:
//   node --experimental-strip-types --no-warnings tools/rotation/pck.ts [--offline]
// In the kernel a satellite's periodic terms are coefficients on its system's angles (BODY5_NUT_PREC_ANGLES for
// Jupiter's moons: phase in degrees and rate in degrees per Julian century); sin for RA and W, cos for Dec.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";

export const PCK_URL = "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc";
/**
 * The moons that carry a map (T-126), Phobos and Deimos with their shapes (T-127), and (T-168) the small moons with
 * measured shapes: Amalthea, Thebe, Phoebe, Janus, Epimetheus, Prometheus, Pandora, Larissa, Proteus.
 */
export const MOON_IDS = [
  401, 402, 501, 502, 503, 504, 505, 514, 601, 602, 603, 604, 605, 606, 608, 609, 610, 611, 616, 617, 701, 702, 703,
  704, 705, 801, 807, 808, 901,
];
/**
 * T-163: Pluto, Ceres and comet 67P (with its measured shape), app (Horizons) ID -> the
 * kernel's NAIF ID (Ceres is 2000001 there, 20000001 in Horizons' small-body numbering) and the kernel. Ceres takes
 * the Dawn mission's final model (NAIF's dawn_ceres_v06.tpc: "Dawn Final", Raymond and Roatsch 2018, archived in
 * DAWN-A-FC2-5-CERESSHAPESPC-V1.0), which is the one Horizons uses; pck00011's pre-Dawn IAU 2015 model is 0.3 degree
 * off it. T-166: 9P/Tempel 1 takes pck00011's IAU 2015 model (Stardust NExT epoch), the frame of the Thomas et al. 2013
 * shape. Horizons does not: it times the Deep Impact kernel di_tempel1_v02.tpc (pole 293.80, 72.62; W 252.63 + 212.06409
 * d at J2000) from pck00011's BODY1000093_CONSTANTS_JED_EPOCH, a mix of two kernels that no shape model is in.
 */
export const DAWN_CERES_URL = "https://naif.jpl.nasa.gov/pub/naif/DAWN/kernels/pck/dawn_ceres_v06.tpc";
/**
 * T-168: Vesta takes the model of Park et al. 2025 (Nature Astronomy, "A small core in Vesta inferred by Dawn's
 * observations") from NAIF's dawn_vesta_grv221108_v1.tpc: a moving pole, a quadratic spin and periodic terms on its own
 * angles. Horizons uses it (its radii, 284.62 x 277.24 x 226.33 km, are this kernel's); pck00011's IAU 2015 model
 * drifts from it by 1.9 degrees over 2000-2028.
 */
export const DAWN_VESTA_URL = "https://naif.jpl.nasa.gov/pub/naif/DAWN/kernels/pck/dawn_vesta_grv221108_v1.tpc";
export const SMALL_IDS: Readonly<Record<number, { naif: number; kernel: string }>> = {
  999: { naif: 999, kernel: PCK_URL },
  20000001: { naif: 2000001, kernel: DAWN_CERES_URL },
  1000012: { naif: 1000012, kernel: PCK_URL },
  // T-168: Vesta
  20000004: { naif: 2000004, kernel: DAWN_VESTA_URL },
  // T-166: 9P/Tempel 1
  1000093: { naif: 1000093, kernel: PCK_URL },
};

const J2000_JD = 2451545.0;

export type Term = [number, number, number, "T" | "d", number?];
export interface Quantity {
  c: number[];
  terms?: Term[];
}
export interface Model {
  ra: Quantity;
  dec: Quantity;
  w: Quantity;
}

/** The numeric variables assigned in a kernel's \begindata sections (comment text is skipped). */
export function parseKernel(text: string): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const data = text
    .split(/\\begindata/)
    .slice(1)
    .map((s) => s.split(/\\begintext/)[0]!)
    .join("\n");
  // A list in parentheses, or one bare value (pck00011 writes BODY4_MAX_PHASE_DEGREE = 2; D-021).
  const re = /([A-Z0-9_]+)\s*=\s*(?:\(([^)]*)\)|([^\s(]+))/g;
  for (let m = re.exec(data); m; m = re.exec(data)) {
    const list = m[2] ?? m[3]!;
    if (list.includes("'")) continue; // strings
    const v = list
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((x) => Number(x.replace(/[dD]/, "E")));
    if (v.some((x) => !Number.isFinite(x))) throw new Error(`${m[1]}: not numbers`);
    out.set(m[1]!, v);
  }
  return out;
}

/** Trailing zero coefficients dropped, at least two kept. */
const poly = (c: number[]): number[] => {
  const o = [...c];
  while (o.length > 2 && o.at(-1) === 0) o.pop();
  return o;
};

/** Body `id`'s model from parsed kernel variables; throws when a quantity is missing. */
export function moonModel(vars: Map<string, number[]>, id: number): Model {
  const get = (k: string): number[] => {
    const v = vars.get(`BODY${id}_${k}`);
    if (!v) throw new Error(`BODY${id}_${k}: not in the kernel`);
    return v;
  };
  const system = Math.floor(id / 100);
  const degree = vars.get(`BODY${system}_MAX_PHASE_DEGREE`)?.[0] ?? 1;
  if (degree !== 1 && degree !== 2) throw new Error(`BODY${system}: phase degree ${degree} not supported`);
  // T-168: a body may carry its own angles (Vesta in Dawn's gravity kernel), used before its system's
  const angles = vars.get(`BODY${id}_NUT_PREC_ANGLES`) ?? vars.get(`BODY${system}_NUT_PREC_ANGLES`) ?? [];
  const n = degree + 1;
  const quantity = (c: number[], key: string): Quantity => {
    const coef = vars.get(`BODY${id}_${key}`) ?? [];
    const terms: Term[] = [];
    coef.forEach((a, k) => {
      if (a === 0) return;
      if (n * k + degree >= angles.length) throw new Error(`BODY${id}_${key}: angle ${k + 1} missing`);
      const quad = degree === 2 ? angles[n * k + 2]! : 0;
      terms.push(
        quad ? [a, angles[n * k]!, angles[n * k + 1]!, "T", quad] : [a, angles[n * k]!, angles[n * k + 1]!, "T"],
      );
    });
    return terms.length ? { c: poly(c), terms } : { c: poly(c) };
  };
  const model: Model = {
    ra: quantity(get("POLE_RA"), "NUT_PREC_RA"),
    dec: quantity(get("POLE_DEC"), "NUT_PREC_DEC"),
    w: quantity(get("PM"), "NUT_PREC_PM"),
  };
  // T-163: a body's constants may hold at their own epoch (9P/Tempel 1: the Stardust NExT flyby, T-166), not J2000;
  // moved to J2000 here, which a fixed pole and a uniform spin allow
  const epoch = vars.get(`BODY${id}_CONSTANTS_JED_EPOCH`)?.[0];
  if (epoch !== undefined && epoch !== J2000_JD) {
    const fixed = (q: Quantity): boolean => !q.terms && q.c.slice(1).every((x) => x === 0);
    if (!fixed(model.ra) || !fixed(model.dec) || model.w.terms || model.w.c.length > 2)
      throw new Error(`BODY${id}: constants at JED ${epoch} with a moving pole or a changing spin`);
    const [w0, rate] = model.w.c as [number, number];
    model.w.c = [(((w0 - rate * (epoch - J2000_JD)) % 360) + 360) % 360, rate];
  }
  return model;
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const client = new PoliteClient({
    cacheDir: path(".cache/naif"),
    name: "NAIF",
    offline: process.argv.includes("--offline"),
    budget: 4,
  });
  const kernels = new Map<string, Map<string, number[]>>();
  for (const url of new Set([PCK_URL, ...Object.values(SMALL_IDS).map((k) => k.kernel)]))
    kernels.set(url, parseKernel((await client.get(url)).body));
  const vars = kernels.get(PCK_URL)!;
  const file = path("data/rotation.json");
  const rot = JSON.parse(readFileSync(file, "utf8")) as { source: string; bodies: Record<string, Model> };
  for (const id of MOON_IDS) rot.bodies[String(id)] = moonModel(vars, id);
  for (const [id, k] of Object.entries(SMALL_IDS)) rot.bodies[id] = moonModel(kernels.get(k.kernel)!, k.naif);
  if (!rot.source.includes("pck00011"))
    rot.source += `; moons from NAIF pck00011.tpc (${PCK_URL}), the same WGCCRE 2015 models`;
  // one quantity per line, as the file was written by hand (prettier wraps the long ones)
  const body = (m: Model): string =>
    `{\n${(["ra", "dec", "w"] as const).map((k) => `"${k}": ${JSON.stringify(m[k])}`).join(",\n")}\n}`;
  const { bodies, ...head } = rot;
  const top = Object.entries(head).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const list = Object.entries(bodies).map(([k, m]) => `${JSON.stringify(k)}: ${body(m)}`);
  writeFileSync(file, `{\n${[...top, `"bodies": {\n${list.join(",\n")}\n}`].join(",\n")}\n}\n`);
  console.log(`rotation: ${MOON_IDS.length} moons and ${Object.keys(SMALL_IDS).length} small bodies`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
