// T-140 (VN-EXT-031): fetches each rover's MMGIS waypoints, PDS MER traverse zip, source-data spreadsheet or Mars
// Pathfinder rover camera index (T-193), builds
// the Apollo LRVs and Lunokhod 2 from data/traverse/ (T-173, T-174, T-178), Lunokhod 1 and Yutu-2 from LROC's GeoJSON
// and data/traverse/ (T-170) (tools/traverse/parse.ts) and writes
// public/traverse/<site>.json. Run by hand: `npm run traverse [-- --offline]`. Through the polite client, cached in
// .cache/traverse by URL, so a rebuild on the same cache is byte-identical; the answers are recorded, trimmed, in
// testdata/traverse/ for the tests.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { PoliteClient } from "../net/polite.ts";
import { apolloTraverse, navTraverse, type ApolloTable, type NavTable } from "./apollo.ts";
import { lunarDayTraverse, parseLrocLines, parseLrocPoints, sightingTraverse, type LunarDayTable } from "./lroc.ts";
import { datedTraverse, type DatedTable } from "./lunokhod.ts";
import { parseMerZip, parseMpfIndex, parseWaypoints, parseZhurongXlsx, ROVERS, toTraverse } from "./parse.ts";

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
    const binary = r.format === "mer" || r.format === "zhurong";
    const res = await client.get(r.url, {}, binary);
    const bytes = (): Uint8Array => new Uint8Array(Buffer.from(res.body, "base64"));
    const wps =
      r.format === "mer"
        ? parseMerZip(bytes())
        : r.format === "zhurong"
          ? parseZhurongXlsx(bytes(), r.origin!.lat, r.origin!.lon)
          : r.format === "mpf"
            ? parseMpfIndex(res.body, {
                lat0: r.origin!.lat,
                lon0: r.origin!.lon,
                landingUtc: r.landingUtc,
                landingSol: r.landingSol,
              })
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
  // T-173: Apollo LRVs from hand tables of published facts (no fetch)
  // T-174, T-175: Apollo 15 and 16 from the navigation readouts of TN D-7469
  for (const f of ["apollo15", "apollo16", "apollo17"]) {
    const json: unknown = JSON.parse(readFileSync(path(`data/traverse/${f}.json`), "utf8"));
    const track = "traverses" in (json as object) ? navTraverse(json as NavTable) : apolloTraverse(json as ApolloTable);
    const text = `${JSON.stringify(JSON.parse(stableStringify(track)))}\n`;
    writeFileSync(`${dir}/${track.site}.json`, text);
    const last = track.points.at(-1)!;
    console.log(`${track.name}: ${track.points.length} points, to ${last[0]} h, ${(last[3]! / 1000).toFixed(2)} km`);
  }
  // T-178: Lunokhod 2 from the dated places of Karachevtseva et al. 2017
  {
    const track = datedTraverse(JSON.parse(readFileSync(path("data/traverse/lunokhod2.json"), "utf8")) as DatedTable);
    const text = `${JSON.stringify(JSON.parse(stableStringify(track)))}\n`;
    writeFileSync(`${dir}/${track.site}.json`, text);
    const last = track.points.at(-1)!;
    console.log(`${track.name}: ${track.points.length} points, to day ${last[0]}, ${(last[3]! / 1000).toFixed(2)} km`);
  }
  // T-170: Lunokhod 1 and Yutu-2 from the LROC featured-site GeoJSON (path, stops or dated sightings) and a hand table
  for (const f of ["lunokhod1", "yutu2"]) {
    const t = JSON.parse(readFileSync(path(`data/traverse/${f}.json`), "utf8")) as LunarDayTable;
    const lines = parseLrocLines(JSON.parse((await client.get(t.pathUrl)).body));
    const pts = parseLrocPoints(JSON.parse((await client.get(t.pointsUrl)).body));
    const track = "days" in t ? lunarDayTraverse(t, lines, pts) : sightingTraverse(t, lines, pts);
    const text = `${JSON.stringify(JSON.parse(stableStringify(track)))}\n`;
    writeFileSync(`${dir}/${track.site}.json`, text);
    const last = track.points.at(-1)!;
    console.log(
      `${track.name}: ${track.points.length} points, to day ${last[0]}, ${(last[3]! / 1000).toFixed(2)} km, ${text.length} B`,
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
