// T-209 (VN-INF-007): writes data/bodyfacts.json, the physical facts of every natural body in data/catalog.json, from
// public-domain sources (tools/bodyfacts/parse.ts). Run by hand: `npm run bodyfacts [-- --offline | --refresh]`. Each
// page and answer goes through the polite client (tools/net/polite.ts), cached in .cache/bodyfacts by URL, so a
// rebuild on the same cache is byte-identical. The planets, the Moon and Pluto come from NSSDCA's sheet; the other
// moons from JPL's satellite tables; dwarf planets, asteroids and comets from the Small-Body Database.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";
import { FACT_KEYS, type BodyFactsFile, type Fact } from "../../src/core/bodyfacts.ts";
import {
  NSSDCA_COLUMNS,
  ordered,
  parsePlanetSheet,
  parseSatPeriods,
  parseSatPhys,
  parseSbdb,
  parseSunSheet,
  sbdbUrl,
  SOURCES,
} from "./parse.ts";

interface CatalogEntry {
  id: number;
  name: string;
  type: string;
  aliases: string[];
}

/** The SBDB designation of a small body: the number of a numbered one ("1 Ceres" → "1"), else its first alias. */
export function designation(o: CatalogEntry): string {
  const a = o.aliases[0] ?? o.name;
  const m = /^(\d+) /.exec(a);
  return m ? m[1]! : a;
}

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const client = new PoliteClient({
    cacheDir: path(".cache/bodyfacts"),
    name: "NASA NSSDCA and JPL SSD",
    offline: process.argv.includes("--offline"),
    refresh: process.argv.includes("--refresh"),
    budget: 40,
  });
  const catalog = (JSON.parse(readFileSync(path("data/catalog.json"), "utf8")) as { objects: CatalogEntry[] }).objects;
  const natural = catalog.filter((o) => ["star", "planet", "moon", "dwarf", "asteroid", "comet"].includes(o.type));

  const planets = await client.get(SOURCES.nssdca.url);
  const sheet = parsePlanetSheet(planets.body);
  const sun = parseSunSheet((await client.get(SOURCES["nssdca-sun"].url)).body);
  const phys = parseSatPhys((await client.get(SOURCES["jpl-sats"].url)).body);
  const periods = parseSatPeriods((await client.get(SOURCES["jpl-elem"].url)).body);
  const nssdca = new Set(Object.values(NSSDCA_COLUMNS));

  const bodies: Record<string, Fact[]> = {};
  const missing: string[] = [];
  for (const o of natural) {
    let f: Fact[] | undefined;
    if (o.id === 10) f = sun;
    else if (nssdca.has(o.id)) f = sheet.get(o.id);
    else if (o.type === "moon") {
      f = phys.get(o.id);
      const p = periods.get(o.id);
      if (f && p !== undefined) f = [...f, { k: "period", v: p, src: "jpl-elem" }];
    } else f = parseSbdb((await client.get(sbdbUrl(designation(o)))).body);
    if (!f || f.length === 0) {
      missing.push(o.name);
      continue;
    }
    bodies[String(o.id)] = ordered(f, FACT_KEYS);
  }
  const used = new Set(Object.values(bodies).flatMap((f) => f.map((x) => x.src)));
  const out: BodyFactsFile = {
    retrieved: planets.retrieved.slice(0, 10),
    sources: Object.fromEntries(Object.entries(SOURCES).filter(([k]) => used.has(k))),
    bodies,
  };
  writeFileSync(path("data/bodyfacts.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(
    `bodyfacts: ${Object.keys(bodies).length} of ${natural.length} natural bodies` +
      (missing.length ? `; none for ${missing.join(", ")}` : "") +
      `; retrieved ${out.retrieved}`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  });
}
