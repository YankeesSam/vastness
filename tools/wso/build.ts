// T-287 (VN-SCN-031): `npm run wso [-- --offline] [--refresh]`. Fetches WSO's source-surface charts (parse.ts), one
// file a Carrington rotation since May 1976, serially and cached in .cache/wso, and writes public/spaceweather/hcs.bin
// (src/core/spaceweather/hcsfile.ts) and data/wso.json. --refresh asks again for the list and the last three rotations,
// which WSO recomputes as observations come in; older rotations do not change.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeHcs } from "../../src/core/spaceweather/hcsfile.ts";
import { stableStringify } from "../ephem/main.ts";
import { cacheKey, PoliteClient } from "../net/polite.ts";
import { joinRotations, listedRotations, parseRotation, WSO_FIRST_CR, WSO_INDEX_URL, wsoUrl } from "./parse.ts";

const CREDIT = "Wilcox Solar Observatory, Stanford University, courtesy of J. T. Hoeksema";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const cacheDir = path(".cache/wso");
  const client = new PoliteClient({ cacheDir, name: "WSO", offline: process.argv.includes("--offline"), budget: 1000 });
  const forget = (url: string) => {
    if (!process.argv.includes("--refresh")) return;
    for (const ext of [".body", ".meta.json"]) rmSync(`${cacheDir}/${cacheKey(url)}${ext}`, { force: true });
  };
  forget(WSO_INDEX_URL);
  const index = await client.get(WSO_INDEX_URL);
  const rotations = listedRotations(index.body);
  rotations.slice(-3).forEach((cr) => forget(wsoUrl(cr)));
  const fields: Float64Array[] = [];
  let retrieved = index.retrieved;
  for (const cr of rotations) {
    const r = await client.get(wsoUrl(cr));
    if (r.retrieved > retrieved) retrieved = r.retrieved;
    fields.push(parseRotation(r.body, cr));
    if (cr % 25 === 0) process.stdout.write(`\rCR ${cr}  `);
  }
  const maps = joinRotations(WSO_FIRST_CR, fields);
  const bytes = encodeHcs(maps);
  mkdirSync(path("public/spaceweather"), { recursive: true });
  writeFileSync(path("public/spaceweather/hcs.bin"), new Uint8Array(bytes));
  const last = maps.first + maps.count - 1;
  writeFileSync(
    path("data/wso.json"),
    stableStringify({
      credit: CREDIT,
      first: maps.first,
      last,
      retrieved: retrieved.slice(0, 10),
      source: wsoUrl(0).replace(".0.", ".NNNN."),
    }),
  );
  console.log(
    `\nwso: CR ${maps.first}..${last}, ${bytes.byteLength} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
