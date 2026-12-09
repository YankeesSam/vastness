// T-144 (VN-EXT-032): adds measured angular diameters (JMDC, VizieR II/345) and effective temperatures (SIMBAD
// mesFe_h) to data/neighbours.json, by the rule in tools/neighbours/parse.ts, and (T-181) the companions' orbits from
// the Sixth Orbit Catalog (tools/neighbours/orb6.ts). Run by hand: `npm run neighbours [-- --offline]`. Through the polite client (tools/net/polite.ts), cached in .cache/neighbours by the URL, so a rebuild
// on the same cache is byte-identical. The answers are recorded, trimmed, in testdata/neighbours/ for the tests.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PoliteClient } from "../net/polite.ts";
import { ORB6_ORBITS, parseOrbits } from "./orb6.ts";
import { chooseDiameter, chooseTeff, jmdcUrl, parseJmdc, parseTeff, teffUrl } from "./parse.ts";

interface Entry {
  simbad: string;
  raDeg: number;
  decDeg: number;
  diameter?: unknown;
  /** T-195: with a bibcode, a component's temperature from its paper (SIMBAD has only the blended system): kept. */
  teff?: { k?: number; bibcode?: string };
  /**
   * T-181: a companion drawn by its orbit about its primary: the ORB6 line it is keyed to, the elements filled in.
   * T-195: with a bibcode, a paper's orbit where ORB6's is incomplete: kept as written.
   */
  orbit?: { wds: string; pair: string; bibcode?: string; [k: string]: unknown };
  [k: string]: unknown;
}

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const client = new PoliteClient({
    cacheDir: path(".cache/neighbours"),
    name: "VizieR and SIMBAD",
    offline: process.argv.includes("--offline"),
    budget: 64,
    timeoutMs: 120_000,
  });
  const file = path("data/neighbours.json");
  const data = JSON.parse(readFileSync(file, "utf8")) as { stars: Entry[]; blackHoles: Entry[] };
  const all = [...data.stars, ...data.blackHoles];

  const recorded: Record<string, string[]> = {};
  for (const s of all) {
    const body = (await client.get(jmdcUrl(s.raDeg, s.decDeg))).body;
    const lines = body.split("\n").filter((l) => l.trim() !== "" && !l.startsWith("#"));
    recorded[s.simbad] = lines;
    const d = chooseDiameter(parseJmdc(lines.join("\n")));
    if (d) s.diameter = d;
    else delete s.diameter;
  }
  const fromSimbad = all.filter((s) => !s.teff?.bibcode);
  const teffRes = await client.get(teffUrl(fromSimbad.map((s) => s.simbad)));
  const rows = parseTeff(teffRes.body);
  for (const s of fromSimbad) {
    const t = chooseTeff(rows, s.simbad);
    if (t) s.teff = t;
    else delete s.teff;
  }

  // T-181: the companions' orbits from the Sixth Orbit Catalog, by WDS designation and pair
  const orbits = parseOrbits((await client.get(ORB6_ORBITS)).body);
  for (const s of all) {
    if (!s.orbit || s.orbit.bibcode) continue;
    const { wds, pair } = s.orbit;
    const o = orbits.filter((x) => x.wds === wds && x.pair === pair);
    if (o.length !== 1) throw new Error(`ORB6 has ${o.length} orbits for ${wds} ${pair}`);
    const { raDeg: _ra, decDeg: _dec, ...elements } = o[0]!;
    s.orbit = elements;
  }

  mkdirSync(path("testdata/neighbours"), { recursive: true });
  writeFileSync(path("testdata/neighbours/jmdc.json"), `${JSON.stringify(recorded, null, 1)}\n`);
  writeFileSync(path("testdata/neighbours/teff.csv"), teffRes.body.endsWith("\n") ? teffRes.body : `${teffRes.body}\n`);
  writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  const nd = all.filter((s) => s.diameter).length;
  const nt = all.filter((s) => s.teff).length;
  console.log(
    `neighbours: ${nd}/${all.length} diameters, ${nt}/${all.length} temperatures (retrieved ${teffRes.retrieved.slice(0, 10)})`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
