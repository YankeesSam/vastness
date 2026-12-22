// T-108 (VN-EXT-014): writes data/exoplanets.json from the NASA Exoplanet Archive (tools/exoplanets/parse.ts). Run by
// hand: `npm run exoplanets [-- --offline]`. One TAP request through the polite client (tools/net/polite.ts), cached in
// .cache/exoplanets by the URL, so a rebuild on the same cache is byte-identical; `-- --refresh` asks again. Needs
// .cache/stars/heasarc_bsc5p.tdat.gz (`npm run stars -- --fetch`). A trimmed copy of the answer (six hosts) is
// recorded in testdata/exoplanets/ for the tests.

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";
import { parseTdat } from "../stars/build.ts";
import { STAR_MAG_LIMIT } from "../../src/core/sky/stars.ts";
import { crossMatch, parseHosts, tapUrl, type CatalogueStar } from "./parse.ts";

const RECORDED = new Set(["51 Peg", "Proxima Cen", "eps Eri", "ups And", "tau Cet", "TRAPPIST-1"]);

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const client = new PoliteClient({
    cacheDir: path(".cache/exoplanets"),
    name: "NASA Exoplanet Archive",
    offline: process.argv.includes("--offline"),
    refresh: process.argv.includes("--refresh"),
    budget: 2,
    timeoutMs: 180_000,
  });
  const res = await client.get(tapUrl());
  const hosts = parseHosts(res.body);

  const nb = JSON.parse(readFileSync(path("data/neighbours.json"), "utf8")) as {
    stars: { id: number; raDeg: number; decDeg: number; vmag?: number }[];
  };
  const neighbours: CatalogueStar[] = nb.stars.map((s) => ({
    key: s.id,
    raDeg: s.raDeg,
    decDeg: s.decDeg,
    vmag: s.vmag ?? null,
  }));
  const bsc: CatalogueStar[] = parseTdat(
    gunzipSync(readFileSync(path(".cache/stars/heasarc_bsc5p.tdat.gz"))).toString("latin1"),
  )
    .filter((s) => s.vmag <= STAR_MAG_LIMIT && Number.isFinite(s.raDeg) && Number.isFinite(s.decDeg))
    .map((s) => ({ key: s.hr, raDeg: s.raDeg, decDeg: s.decDeg, vmag: s.vmag }));

  const out = crossMatch(hosts, neighbours, bsc, res.retrieved.slice(0, 10));
  writeFileSync(path("data/exoplanets.json"), JSON.stringify(out, null, 2) + "\n");

  const rows = (JSON.parse(res.body) as { hostname: string; pl_name: string }[])
    .filter((r) => RECORDED.has(r.hostname))
    .sort((a, b) => a.pl_name.localeCompare(b.pl_name));
  writeFileSync(path("testdata/exoplanets/pscomppars.json"), JSON.stringify(rows, null, 1) + "\n");

  const planets = out.hosts.reduce((n, h) => n + h.planets.length, 0);
  console.log(
    `exoplanets: ${hosts.length} hosts asked, ${out.hosts.length} star-field hosts (${planets} planets), ` +
      `${Object.keys(out.neighbours).length} named neighbours with planets; retrieved ${out.retrieved}`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
