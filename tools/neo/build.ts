// T-087 (VN-EXT-002): fetches the CNEOS close approaches over the window in data/neo.json and each object's SBDB
// orbit, and writes public/neo/close-approaches.json. T-121 (VN-EXT-019): then Sentry, Scout (one sampled orbit per
// object) and the fireball reports, written to public/neo/hazard.json. T-278 (VN-SCN-026):
// last the SBDB orbit covariances of data/neo.json's `uncertainty` list, to public/neo/uncertainty.json. Run by hand or by the refresh job:
//   node --experimental-strip-types --no-warnings tools/neo/build.ts [--offline] [--refresh]
// --refresh (T-236, the weekly feed refresh) asks Sentry, Scout, the fireball list and the covariances afresh, whose URLs never change;
// the close approaches follow data/neo.json's build_date, and an object's SBDB orbit stays cached.
// Serially, 1 s apart, cached in .cache/neo (tools/net/polite.ts), so a rebuild on the same cache is byte-identical.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { PoliteClient } from "../net/polite.ts";
import {
  buildHazard,
  fireballUrl,
  parseFireballs,
  parseScout,
  parseScoutOrbit,
  parseSentry,
  scoutOrbitUrl,
  scoutUrl,
  sentryUrl,
} from "./hazard.ts";
import { buildNeo, cadUrl, parseCad, parseSbdb, sbdbUrl, type NeoConfig, type SbdbOrbit } from "./parse.ts";
import { buildUncertainty, parseUncertainty, uncertaintyUrl, type UncertaintyTarget } from "./uncertainty.ts";

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const cfg = JSON.parse(readFileSync(path("data/neo.json"), "utf8")) as NeoConfig & {
    sentry_max: number;
    uncertainty: UncertaintyTarget[];
  };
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
    `\nneo: ${file.approaches.length} close approaches within ${cfg.dist_max_au} au, ${file.window.start}..${file.window.end}; ${out.length} bytes`,
  );

  const hz: string[] = [];
  const hazardClient = process.argv.includes("--refresh")
    ? new PoliteClient({ cacheDir: path(".cache/neo"), name: "SSD API", offline, refresh: true, budget: 200 })
    : client;
  const got = async (url: string): Promise<unknown> => {
    const r = await hazardClient.get(url);
    hz.push(r.retrieved.slice(0, 10));
    return JSON.parse(r.body);
  };
  const sentry = parseSentry(await got(sentryUrl()));
  const fireballs = parseFireballs(await got(fireballUrl()));
  const scout = parseScout(await got(scoutUrl()));
  for (const o of scout) {
    try {
      o.orbit = parseScoutOrbit(await got(scoutOrbitUrl(o.name)));
    } catch (e) {
      throw new Error(`Scout ${o.name}: ${(e as Error).message}`);
    }
  }
  const hazard = buildHazard(sentry, scout, fireballs, cfg.sentry_max, hz.sort().at(-1) ?? cfg.build_date);
  const hout = recordsJson(hazard as unknown as Record<string, unknown>);
  writeFileSync(path("public/neo/hazard.json"), hout);
  console.log(
    `hazard: Sentry ${hazard.sentry.kept} of ${hazard.sentry.total}; Scout ${scout.length} (${scout.filter((o) => o.orbit).length} with an orbit); fireballs ${fireballs.events.length} located of ${fireballs.total}; ${hout.length} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );

  const dates: string[] = [];
  const clouds = [];
  for (const o of cfg.uncertainty) {
    const r = await hazardClient.get(uncertaintyUrl(o.sstr));
    dates.push(r.retrieved.slice(0, 10));
    clouds.push(parseUncertainty(JSON.parse(r.body), o));
  }
  const uout = recordsJson(
    buildUncertainty(clouds, dates.sort().at(-1) ?? cfg.build_date) as unknown as Record<string, unknown>,
  );
  writeFileSync(path("public/neo/uncertainty.json"), uout);
  console.log(`uncertainty: ${clouds.length} orbit covariances; ${uout.length} bytes`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
