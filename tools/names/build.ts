// T-103 (VN-EXT-008): builds public/names/<Horizons id>.json from the IAU/USGS Gazetteer of Planetary Nomenclature
// for the textured bodies it covers. One request per body, 1 s apart, cached in .cache/names:
//   npm run names [-- --offline]

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";
import { namesText, parseDbf, selectFeatures, unzipOne } from "./parse.ts";

const BODIES: readonly [number, string][] = [
  [199, "MERCURY"],
  [299, "VENUS"],
  [301, "MOON"],
  [499, "MARS"],
];

export const NAMES_CREDIT =
  "Surface names from the Gazetteer of Planetary Nomenclature (IAU Working Group for Planetary System Nomenclature and USGS)";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const client = new PoliteClient({
    cacheDir: path(".cache/names"),
    name: "USGS Gazetteer",
    offline: process.argv.includes("--offline"),
    budget: BODIES.length,
  });
  mkdirSync(path("public/names"), { recursive: true });
  for (const [id, name] of BODIES) {
    const url = `https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/${name}_nomenclature_center_pts.zip`;
    const res = await client.get(url, {}, true);
    const features = selectFeatures(parseDbf(unzipOne(new Uint8Array(Buffer.from(res.body, "base64")), ".dbf")));
    const text = namesText({ id, source: url, retrieved: res.retrieved.slice(0, 10), credit: NAMES_CREDIT, features });
    writeFileSync(path(`public/names/${id}.json`), text);
    console.log(`${name}: ${features.length} features, ${Buffer.byteLength(text)} bytes`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
