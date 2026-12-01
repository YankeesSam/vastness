// T-087 (VN-EXT-002): fetches the CNEOS close approaches over the window in data/neo.json and each object's SBDB
// orbit, and writes public/neo/close-approaches.json. Run by hand or by the refresh job:
//   node --experimental-strip-types --no-warnings tools/neo/build.ts [--offline]
// Serially, 1 s apart, cached in .cache/neo (tools/net/polite.ts), so a rebuild on the same cache is byte-identical.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { PoliteClient } from "../net/polite.ts";
import { buildNeo, cadUrl, parseCad, parseSbdb, sbdbUrl, type NeoConfig, type SbdbOrbit } from "./parse.ts";

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const cfg = JSON.parse(readFileSync(path("data/neo.json"), "utf8")) as NeoConfig;
  const offline = process.argv.includes("--offline");
  const client = new PoliteClient({ cacheDir: path(".cache/neo"), name: "SSD API", offline, budget: 400 });
  const retrieved: string[] = [];
  const cad = await client.get(cadUrl(cfg));
  retrieved.push(cad.retrieved.slice(0, 10));
  const rows = parseCad(JSON.parse(cad.body));
  const orbits = new Map<string, SbdbOrbit>();
  for (const des of [...new Set(rows.map((r) => r.des))].sort()) {
    const r = await client.get(sbdbUrl(des));
    retrieved.push(r.retrieved.slice(0, 10));
    try {
      orbits.set(des, parseSbdb(JSON.parse(r.body)));
    } catch (e) {
      throw new Error(`${des}: ${(e as Error).message}`);
    }
    process.stdout.write(`\r${orbits.size}/${rows.length}`);
  }
  const file = buildNeo(rows, orbits, cfg, retrieved.sort().at(-1) ?? cfg.build_date);
  mkdirSync(path("public/neo"), { recursive: true });
  const out = recordsJson(file as unknown as Record<string, unknown>);
  writeFileSync(path("public/neo/close-approaches.json"), out);
  console.log(
    `\nneo: ${file.approaches.length} close approaches within ${cfg.dist_max_au} au, ${file.window.start}..${file.window.end}; ${out.length} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
