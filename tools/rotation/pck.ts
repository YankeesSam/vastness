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
/** The moons that carry a map (T-126), and Phobos and Deimos with their shapes (T-127). */
export const MOON_IDS = [
  401, 402, 501, 502, 503, 504, 601, 602, 603, 604, 605, 606, 608, 701, 702, 703, 704, 705, 801, 901,
];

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
  const angles = vars.get(`BODY${system}_NUT_PREC_ANGLES`) ?? [];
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
  return {
    ra: quantity(get("POLE_RA"), "NUT_PREC_RA"),
    dec: quantity(get("POLE_DEC"), "NUT_PREC_DEC"),
    w: quantity(get("PM"), "NUT_PREC_PM"),
  };
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const client = new PoliteClient({
    cacheDir: path(".cache/naif"),
    name: "NAIF",
    offline: process.argv.includes("--offline"),
    budget: 2,
  });
  const vars = parseKernel((await client.get(PCK_URL)).body);
  const file = path("data/rotation.json");
  const rot = JSON.parse(readFileSync(file, "utf8")) as { source: string; bodies: Record<string, Model> };
  for (const id of MOON_IDS) rot.bodies[String(id)] = moonModel(vars, id);
  if (!rot.source.includes("pck00011"))
    rot.source += `; moons from NAIF pck00011.tpc (${PCK_URL}), the same WGCCRE 2015 models`;
  // one quantity per line, as the file was written by hand (prettier wraps the long ones)
  const body = (m: Model): string =>
    `{\n${(["ra", "dec", "w"] as const).map((k) => `"${k}": ${JSON.stringify(m[k])}`).join(",\n")}\n}`;
  const { bodies, ...head } = rot;
  const top = Object.entries(head).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`);
  const list = Object.entries(bodies).map(([k, m]) => `${JSON.stringify(k)}: ${body(m)}`);
  writeFileSync(file, `{\n${[...top, `"bodies": {\n${list.join(",\n")}\n}`].join(",\n")}\n}\n`);
  console.log(`rotation: ${MOON_IDS.length} moons from pck00011.tpc`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
