// T-109 (VN-EXT-013): fetches the in-situ datasets data/insitu.json chooses from HAPI servers (NASA CDAWeb; from
// T-117 also NASA PDS PPI and CDPP AMDA) and
// writes binned means to public/insitu/<file>.json (T-135: responses are binned one at a time, read back from the cache):
//   node --experimental-strip-types --no-warnings tools/hapi/build.ts [--offline] [--refresh] [--only <file>]
// Per dataset one /info request and one /data request per four years (or per chunk_days), through the polite client, cached in
// .cache/hapi (a rebuild from the cache is byte-identical). The app never asks CDAWeb itself (ADR-0005).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { PoliteClient } from "../net/polite.ts";
import {
  buildInsitu,
  chunks,
  hapiDataUrl,
  hapiInfoUrl,
  orderedParams,
  skipSpans,
  type DatasetResponses,
  type HapiInfo,
  type HapiServer,
  type InsituChoice,
  withinInfo,
} from "./parse.ts";

const YEARS_PER_REQUEST = 4;

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const config = JSON.parse(readFileSync(path("data/insitu.json"), "utf8")) as {
    servers: Record<string, HapiServer>;
    spacecraft: InsituChoice[];
  };
  const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : undefined;
  // One polite client per server: one request in flight to each, 1 s apart.
  const clients = new Map<string, PoliteClient>();
  const client = (key: string): PoliteClient => {
    let c = clients.get(key);
    if (!c) {
      c = new PoliteClient({
        cacheDir: path(".cache/hapi"),
        name: config.servers[key]!.name,
        offline: process.argv.includes("--offline"),
        refresh: process.argv.includes("--refresh"),
        budget: 1000,
        timeoutMs: 180_000,
      });
      clients.set(key, c);
    }
    return c;
  };
  mkdirSync(path("public/insitu"), { recursive: true });

  async function fetchDataset(
    serverKey: string,
    d: { dataset: string; start: string; stop: string; chunk_days?: number; skip?: Array<[string, string]> },
    wanted: string[],
  ): Promise<{ info: HapiInfo; csv: Iterable<string>; retrieved: string }> {
    const server = config.servers[serverKey];
    if (!server) throw new Error(`data/insitu.json: no server ${serverKey}`);
    const info = await client(serverKey).get(hapiInfoUrl(server.url, d.dataset, server.hapi));
    const parsed = JSON.parse(info.body) as HapiInfo;
    const params = orderedParams(parsed, wanted);
    // Fetch (or find cached) every chunk, keeping only its URL; buildInsitu reads them back one at a time (T-135).
    const urls: string[] = [];
    let retrieved = info.retrieved;
    const spans = skipSpans(chunks(d.start, d.stop, YEARS_PER_REQUEST, d.chunk_days), d.skip ?? []);
    for (const span of server.clamp ? withinInfo(spans, parsed) : spans) {
      const url = hapiDataUrl(server.url, d.dataset, params, span, server.hapi);
      const r = await client(serverKey).get(url);
      urls.push(url);
      if (r.retrieved > retrieved) retrieved = r.retrieved;
    }
    const c = client(serverKey);
    return {
      info: parsed,
      csv: {
        *[Symbol.iterator]() {
          for (const u of urls) yield c.cachedBody(u);
        },
      },
      retrieved,
    };
  }

  for (const c of config.spacecraft) {
    if (only && c.file !== only) continue;
    const key = c.server ?? "cdaweb";
    const main = await fetchDataset(
      key,
      c,
      c.series.map((s) => s.param),
    );
    let retrieved = main.retrieved;
    const more: DatasetResponses[] = [];
    const credits = [c.credit ?? config.servers[key]!.credit];
    for (const m of c.more ?? []) {
      const mk = m.server ?? key;
      const r = await fetchDataset(mk, m, Object.values(m.params));
      more.push({ info: r.info, csv: r.csv, params: m.params });
      if (r.retrieved > retrieved) retrieved = r.retrieved;
      const credit = config.servers[mk]!.credit;
      // A credit already naming the server (Galileo: both DOIs in its own credit) is not repeated.
      if (!credits.some((x) => x.includes(credit))) credits.push(credit);
    }
    const server = config.servers[key]!;
    const file = buildInsitu(
      c,
      main.info,
      main.csv,
      {
        retrieved: retrieved.slice(0, 10),
        credit: credits.join("; "),
        source: `${server.url}/data?${server.hapi.startsWith("3") ? "dataset" : "id"}=${c.dataset}`,
      },
      more,
    );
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
