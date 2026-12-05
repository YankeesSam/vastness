// T-162 (VN-EXT-033): fetches NOAA SWPC's solar region summaries and daily solar data from the SWPC FTP warehouse
// (the https mirror did not answer) and writes one file a year to public/spaceweather/srs/YYYY.json:
//   node --experimental-strip-types --no-warnings tools/swpc/srs-build.ts [--offline] [--refresh] [--from=YYYY]
// FTP goes through curl as a child process behind the polite client (one request at a time, 1 s apart, a budget,
// the project User-Agent, cached in .cache/swpc-srs). Finished years are one archive and one DSD file each; the
// current year is a folder of daily reports and quarterly DSD files. --refresh refetches the current year only.

import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { recordsJson } from "../net/json.ts";
import { cacheKey, PoliteClient, USER_AGENT } from "../net/polite.ts";
import { buildSrsYear, currentYearUrls, listingNames, SRS_CREDIT, SRS_FIRST_YEAR, untarGz, yearUrls } from "./srs.ts";

/** A fetch for ftp:// URLs over curl: the body on success, a thrown error otherwise (the client stops the run). */
export function curlFetch(url: string | URL | Request): Promise<Response> {
  const u = String(url);
  return new Promise((resolve, reject) => {
    execFile(
      "curl",
      ["--silent", "--show-error", "--fail", "--max-time", "180", "--user-agent", USER_AGENT, u],
      { encoding: "buffer", maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) reject(new Error(`curl ${u}: ${stderr.toString().trim() || err.message}`));
        else resolve(new Response(new Uint8Array(stdout), { status: 200 }));
      },
    );
  });
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
  const now = new Date();
  const thisYear = now.getUTCFullYear();
  const from = Number(arg("from") ?? SRS_FIRST_YEAR);
  const offline = process.argv.includes("--offline");
  const cacheDir = path(".cache/swpc-srs");
  const client = new PoliteClient({
    cacheDir,
    name: "SWPC FTP",
    offline,
    fetch: curlFetch as typeof fetch,
    budget: 2 * (thisYear - from) + 380,
  });
  // the current year's folder, its newest report and its quarterly files change daily: --refresh drops them from
  // the cache (past days' reports do not change and stay cached)
  const forget = (url: string) => {
    if (!process.argv.includes("--refresh")) return;
    for (const ext of [".body", ".meta.json"]) rmSync(`${cacheDir}/${cacheKey(url)}${ext}`, { force: true });
  };
  const out = path("public/spaceweather/srs");
  mkdirSync(out, { recursive: true });
  const written = new Set<string>();
  let total = 0;
  for (let year = from; year <= thisYear; year++) {
    let srs: string[];
    let dsd: string[];
    let source: string;
    const retrieved: string[] = [];
    if (year < thisYear) {
      const u = yearUrls(year);
      const tgz = await client.get(u.srs, {}, true);
      const txt = await client.get(u.dsd);
      retrieved.push(tgz.retrieved, txt.retrieved);
      srs = [...untarGz(Buffer.from(tgz.body, "base64")).values()];
      dsd = [txt.body];
      source = `${u.srs}, ${u.dsd}`;
    } else {
      const u = currentYearUrls(year);
      forget(u.srsDir);
      const list = await client.get(u.srsDir);
      retrieved.push(list.retrieved);
      const names = listingNames(list.body)
        .filter((n) => /^\d{8}SRS\.txt$/.test(n))
        .sort();
      srs = [];
      for (const n of names) {
        if (n === names.at(-1)) forget(`${u.srsDir}${n}`);
        const r = await client.get(`${u.srsDir}${n}`);
        srs.push(r.body);
      }
      dsd = [];
      // quarters begun so far (a later quarter has no file yet)
      for (const q of u.dsd.slice(0, Math.floor(now.getUTCMonth() / 3) + 1)) {
        forget(q);
        const r = await client.get(q);
        retrieved.push(r.retrieved);
        dsd.push(r.body);
      }
      source = `${u.srsDir}YYYYMMDDSRS.txt, ${u.dsd[0]!.replace("Q1", "Q1..Q4")}`;
    }
    const file = buildSrsYear(year, srs, dsd, { retrieved: retrieved.sort().at(-1)!.slice(0, 10), source });
    const text = recordsJson(file as unknown as Record<string, unknown>);
    writeFileSync(`${out}/${year}.json`, text);
    written.add(`${year}.json`);
    total += text.length;
    const withRegions = file.days.filter((d) => d.regions !== null).length;
    process.stdout.write(`\r${year}: ${file.days.length} days, ${withRegions} reports, ${text.length} bytes     `);
  }
  for (const f of readdirSync(out)) if (!written.has(f) && Number(f.slice(0, 4)) >= from) rmSync(`${out}/${f}`);
  // the years the app may ask for (it never requests a year not built)
  const years = readdirSync(out)
    .filter((f) => /^\d{4}\.json$/.test(f))
    .map((f) => Number(f.slice(0, 4)))
    .sort((a, b) => a - b);
  writeFileSync(path("data/srs.json"), stableStringify({ credit: SRS_CREDIT, years }));
  console.log(`\nsrs: ${written.size} years, ${total} bytes; ${client.requests} requests, ${client.cacheHits} cached`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
