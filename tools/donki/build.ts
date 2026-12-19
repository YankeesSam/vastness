// T-086 (VN-EXT-001): fetches NASA DONKI's CME, geomagnetic storm (GST) and interplanetary shock (IPS) lists over
// the span in data/spaceweather.json and writes public/spaceweather/donki.json. Run by hand or by the refresh job:
//   node --experimental-strip-types --no-warnings tools/donki/build.ts [--offline]
// The API key comes from NASA_API_KEY or the repository's .env and is never written anywhere (tools/net/polite.ts).
// DONKI refuses ranges over 60 days, so each list is asked for a month at a time, serially, 1 s apart, cached in
// .cache/donki, so a rebuild on the same cache is byte-identical.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { recordsJson } from "../net/json.ts";
import { nasaApiKey, PoliteClient, PoliteError } from "../net/polite.ts";
import { flsumFlares, parseXrsReport, type XrsFlare } from "../ncei/flares.ts";
import { readHdf5Columns } from "../ncei/hdf5.ts";
import { FLARE_RULE, matchFlareClasses } from "./match.ts";
import { buildDonki, monthChunks } from "./parse.ts";

export const DONKI_API = "https://api.nasa.gov/DONKI";

export function donkiUrl(kind: string, start: string, end: string): string {
  return `${DONKI_API}/${kind}?startDate=${start}&endDate=${end}`;
}

// T-263 (VN-EXT-034): NOAA NCEI's GOES XRS flare event lists, for the flares' classes.
export const NCEI_REPORTS =
  "https://www.ngdc.noaa.gov/stp/space-weather/solar-data/solar-features/solar-flares/x-rays/goes/xrs";
export const NCEI_FLSUM = "https://data.ngdc.noaa.gov/platforms/solar-space-observing-satellites/goes";
/** GOES-R satellites with a whole-mission XRS flare summary, in order of preference. */
export const FLSUM_SATELLITES = ["16", "18"];

/** The yearly report files covering start.. (the reports stop at 2017-06-28). */
export function reportFiles(start: string): string[] {
  const out: string[] = [];
  for (let y = Number(start.slice(0, 4)); y <= 2016; y++) out.push(`goes-xrs-report_${y}.txt`);
  return [...out, "goes-xrs-report_2017-ytd.txt"];
}

/** The newest whole-mission summary named in a directory listing, with its end date, or null. */
export function flsumFile(listing: string, sat: string): { name: string; end: string } | null {
  const re = new RegExp(`sci_xrsf-l2-flsum_g${sat}_s(\\d{8})_e(\\d{8})_v[\\d-]+\\.nc`, "g");
  const names = [...new Set([...listing.matchAll(re)].map((m) => m[0]))].sort();
  const name = names.at(-1);
  if (!name) return null;
  const e = /_e(\d{8})_/.exec(name)![1]!;
  return { name, end: `${e.slice(0, 4)}-${e.slice(4, 6)}-${e.slice(6, 8)}` };
}

async function nceiFlares(
  root: (p: string) => string,
  span: { start: string; end: string },
  offline: boolean,
): Promise<{ lists: XrsFlare[][]; retrieved: string[] }> {
  const client = new PoliteClient({ cacheDir: root(".cache/ncei"), name: "NCEI", offline, budget: 30 });
  const retrieved: string[] = [];
  const reports: XrsFlare[] = [];
  for (const f of reportFiles(span.start)) {
    const r = await client.get(`${NCEI_REPORTS}/${f}`);
    retrieved.push(r.retrieved.slice(0, 10));
    reports.push(...parseXrsReport(r.body, `NCEI GOES XRS report ${f.slice(16, -4)}`));
  }
  const lists = [reports.sort((a, b) => a.begin.localeCompare(b.begin))];
  for (const sat of FLSUM_SATELLITES) {
    const dir = `${NCEI_FLSUM}/goes${sat}/l2/data/xrsf-l2-flsum_science/`;
    let file = flsumFile((await client.get(dir)).body, sat);
    // a refresh: the cached listing names a summary that ends before the span does; ask for the listing again
    const stale = new Date(Date.parse(span.end) - 2 * 86_400_000).toISOString().slice(0, 10);
    if (file && file.end < stale && !offline) {
      const again = new PoliteClient({ cacheDir: root(".cache/ncei"), name: "NCEI", refresh: true, budget: 1 });
      file = flsumFile((await again.get(dir)).body, sat) ?? file;
    }
    if (!file) throw new PoliteError(`NCEI: no GOES-${sat} XRS flare summary in ${dir}`);
    const r = await client.get(`${dir}${file.name}`, {}, true);
    retrieved.push(r.retrieved.slice(0, 10));
    const cols = readHdf5Columns(new Uint8Array(Buffer.from(r.body, "base64")));
    lists.push(flsumFlares(cols, `NCEI GOES-${sat} XRS flare summary`));
  }
  return { lists, retrieved };
}

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string): string => fileURLToPath(new URL(p, root));
  const span = (
    JSON.parse(readFileSync(path("data/spaceweather.json"), "utf8")) as { donki: { start: string; end: string } }
  ).donki;
  const offline = process.argv.includes("--offline");
  const key = nasaApiKey(process.env, existsSync(path(".env")) ? readFileSync(path(".env"), "utf8") : null);
  if (!key && !offline) throw new Error("NASA_API_KEY is not set (environment or .env)");
  const secret = key ? { api_key: key } : {};
  const client = new PoliteClient({ cacheDir: path(".cache/donki"), name: "DONKI", offline, budget: 700 });
  const retrieved: string[] = [];
  const get = async (kind: string, a: string, b: string): Promise<unknown> => {
    const r = await client.get(donkiUrl(kind, a, b), secret);
    retrieved.push(r.retrieved.slice(0, 10));
    return r.body.trim() === "" ? [] : JSON.parse(r.body);
  };

  // The flare list: one probe on a client of its own, since a 404 there must not stop the run.
  let flareNote: string | null = null;
  try {
    const probe = new PoliteClient({ cacheDir: path(".cache/donki"), name: "DONKI", offline, budget: 1 });
    await probe.get(donkiUrl("FLR", "2024-05-01", "2024-05-31"), secret);
    flareNote = "DONKI's flare list answers again: flare classes can be added (tools/donki/parse.ts)";
  } catch (e) {
    if (!(e instanceof PoliteError)) throw e;
    flareNote =
      "DONKI's flare list (FLR) was not available when this file was built (HTTP 404 on api.nasa.gov, 2026-11-27): flares are the ones DONKI links to CMEs, with time and source";
  }

  const cme: unknown[] = [];
  const gst: unknown[] = [];
  const ips: unknown[] = [];
  for (const [a, b] of monthChunks(span.start, span.end)) {
    cme.push(await get("CME", a, b));
    gst.push(await get("GST", a, b));
    ips.push(await get("IPS", a, b));
    process.stdout.write(`\r${a}`);
  }
  const file = buildDonki(
    { cme, gst, ips },
    { start: span.start, end: span.end, retrieved: retrieved.sort().at(-1) ?? span.end, flareNote },
  );
  try {
    const ncei = await nceiFlares(path, span, offline);
    const m = matchFlareClasses(file.flares, ncei.lists);
    file.flares = m.flares;
    file.flareNote = `${flareNote}; ${m.matched} of ${m.flares.length} have their GOES class from NOAA NCEI's GOES XRS flare event lists (the yearly reports to 2017, then the GOES-16 and GOES-18 XRS flare summaries, retrieved ${ncei.retrieved.sort().at(-1)}): ${FLARE_RULE}; the GOES-R summaries give science-quality flux without the 0.7 factor of the older operational classes, so flares from mid-2017 while GOES-15 was still NOAA's primary X-ray monitor read about 1.5 times the class announced then (2017-09-06: X14.6 here, X9.3 announced); the others keep the default brightness`;
  } catch (e) {
    if (!(e instanceof PoliteError)) throw e;
    file.flareNote = `${flareNote}; NOAA NCEI's GOES XRS flare lists were not available (${e.message}), so no flare has a class`;
  }
  mkdirSync(path("public/spaceweather"), { recursive: true });
  const out = recordsJson(file as unknown as Record<string, unknown>);
  writeFileSync(path("public/spaceweather/donki.json"), out);
  console.log(
    `\ndonki: ${file.cmes.length} CMEs (${file.skipped.length} without a direction), ${file.flares.length} flares, ${file.storms.length} storms, ${file.shocks.length} shocks; ${out.length} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
