// T-122 (VN-EXT-020): builds public/stars/gaia.bin from one ADQL query on the ESA Gaia archive (tools/gaia/parse.ts
// has the cut and why). Run by hand: `npm run gaia [-- --offline]`. Through the polite client (tools/net/polite.ts):
// one request, cached in .cache/gaia by the URL, so a rebuild on the same cache is byte-identical.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";
import { buildGaia, gaiaUrl } from "./parse.ts";

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const offline = process.argv.includes("--offline");
  const client = new PoliteClient({
    cacheDir: path(".cache/gaia"),
    name: "Gaia archive",
    offline,
    budget: 1,
    timeoutMs: 600_000,
  });
  const res = await client.get(gaiaUrl());
  const { buffer, count } = buildGaia(res.body);
  mkdirSync(path("public/stars"), { recursive: true });
  writeFileSync(path("public/stars/gaia.bin"), Buffer.from(buffer));
  console.log(
    `gaia: ${count} stars, ${buffer.byteLength} bytes -> public/stars/gaia.bin (retrieved ${res.retrieved.slice(0, 10)}${res.fromCache ? ", cached" : ""})`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
