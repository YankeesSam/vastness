// T-109 (VN-EXT-013): fetches the in-situ datasets data/insitu.json chooses from NASA CDAWeb's HAPI service and
// writes binned means to public/insitu/<file>.json:
//   node --experimental-strip-types --no-warnings tools/hapi/build.ts [--offline] [--refresh] [--only <file>]
// Per dataset one /info request and one /data request per four years, through the polite client, cached in
// .cache/hapi (a rebuild from the cache is byte-identical). The app never asks CDAWeb itself (ADR-0005).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { PoliteClient } from "../net/polite.ts";
import { buildInsitu, chunks, hapiDataUrl, orderedParams, type HapiInfo, type InsituChoice } from "./parse.ts";

const YEARS_PER_REQUEST = 4;

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const config = JSON.parse(readFileSync(path("data/insitu.json"), "utf8")) as {
    source: string;
    credit: string;
    spacecraft: InsituChoice[];
  };
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;
  const client = new PoliteClient({
    cacheDir: path(".cache/hapi"),
    name: "CDAWeb HAPI",
    offline: process.argv.includes("--offline"),
    refresh: process.argv.includes("--refresh"),
    budget: 80,
    timeoutMs: 120_000,
  });
  mkdirSync(path("public/insitu"), { recursive: true });
  for (const c of config.spacecraft) {
    if (only && c.file !== only) continue;
    const info = await client.get(`${config.source}/info?id=${c.dataset}`);
    const parsed = JSON.parse(info.body) as HapiInfo;
    const params = orderedParams(
      parsed,
      c.series.map((s) => s.param),
    );
    const bodies: string[] = [];
    let retrieved = info.retrieved;
    for (const span of chunks(c.start, c.stop, YEARS_PER_REQUEST)) {
      const r = await client.get(hapiDataUrl(config.source, c.dataset, params, span));
      bodies.push(r.body);
      if (r.retrieved > retrieved) retrieved = r.retrieved;
    }
    const file = buildInsitu(c, parsed, bodies, {
      retrieved: retrieved.slice(0, 10),
      credit: config.credit,
      source: `${config.source}/data?id=${c.dataset}`,
    });
    const out = recordsJson(file as unknown as Record<string, unknown>);
    writeFileSync(path(`public/insitu/${c.file}.json`), out);
    const have = file.series.map((s) => `${s.key} ${s.values.filter((v) => v !== null).length}`).join(", ");
    console.log(`hapi: ${c.file}: ${file.series[0]!.values.length} bins (${have}); ${out.length} bytes`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
