// T-140 (VN-EXT-031): fetches each rover's MMGIS waypoints or PDS MER traverse zip (tools/traverse/parse.ts) and writes
// public/traverse/<site>.json. Run by hand: `npm run traverse [-- --offline]`. Through the polite client, cached in
// .cache/traverse by URL, so a rebuild on the same cache is byte-identical; the answers are recorded, trimmed, in
// testdata/traverse/ for the tests.

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { PoliteClient } from "../net/polite.ts";
import { parseMerZip, parseWaypoints, ROVERS, toTraverse } from "./parse.ts";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const client = new PoliteClient({
    cacheDir: path(".cache/traverse"),
    name: "traverse",
    offline: process.argv.includes("--offline"),
    budget: 8,
    timeoutMs: 120_000,
  });
  const dir = path("public/traverse");
  mkdirSync(dir, { recursive: true });
  for (const r of ROVERS) {
    const mer = r.format === "mer";
    const res = await client.get(r.url, {}, mer);
    const wps = mer
      ? parseMerZip(new Uint8Array(Buffer.from(res.body, "base64")))
      : parseWaypoints(JSON.parse(res.body));
    const track = toTraverse(r, wps, res.retrieved.slice(0, 10));
    // sorted keys, one line: the points are most of it and nobody reads them by eye
    const text = `${JSON.stringify(JSON.parse(stableStringify(track)))}\n`;
    writeFileSync(`${dir}/${r.site}.json`, text);
    const last = track.points.at(-1)!;
    console.log(
      `${r.name}: ${track.points.length} points, to sol ${last[0]}, ${(last[3]! / 1000).toFixed(2)} km, ${text.length} B`,
    );
  }
  console.log(`traverse: ${client.requests} requests, ${client.cacheHits} cached`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
