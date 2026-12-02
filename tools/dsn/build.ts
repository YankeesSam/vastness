// T-110 (VN-EXT-012): fetches NASA's DSN Now (the dishes of the Deep Space Network, what each is pointed at, and the
// links' rates) and its configuration, and writes the snapshot to public/dsn/dsn.json:
//   node --experimental-strip-types --no-warnings tools/dsn/build.ts [--offline] [--refresh]
// Two requests, cached in .cache/dsn; DSN Now changes every few seconds, so the cache pins a build and --refresh
// takes a new snapshot. The app never asks DSN Now itself (ADR-0005).

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { PoliteClient } from "../net/polite.ts";
import { buildDsn } from "./parse.ts";

export const DSN_URLS = {
  dsn: "https://eyes.nasa.gov/dsn/data/dsn.xml",
  config: "https://eyes.nasa.gov/dsn/config.xml",
};
export const DSN_CREDIT = "Deep Space Network activity from NASA/JPL DSN Now";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const client = new PoliteClient({
    cacheDir: path(".cache/dsn"),
    name: "DSN Now",
    offline: process.argv.includes("--offline"),
    refresh: process.argv.includes("--refresh"),
    budget: 2,
  });
  const dsn = await client.get(DSN_URLS.dsn);
  const config = await client.get(DSN_URLS.config);
  const file = buildDsn(dsn.body, config.body, {
    retrieved: dsn.retrieved.slice(0, 10),
    source: `${DSN_URLS.dsn}, ${DSN_URLS.config}`,
    credit: DSN_CREDIT,
  });
  mkdirSync(path("public/dsn"), { recursive: true });
  const out = recordsJson(file as unknown as Record<string, unknown>);
  writeFileSync(path("public/dsn/dsn.json"), out);
  const links = file.dishes.reduce((n, d) => n + d.links.length, 0);
  console.log(`dsn: ${file.time}, ${file.dishes.length} dishes, ${links} links; ${out.length} bytes`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
