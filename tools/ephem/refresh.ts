// T-047 (VN-DAT-006): `npm run ephem:refresh`. Regenerates the spacecraft whose stored coverage reaches within a
// year of now (their Horizons solutions are predictions that the navigation teams update), asking Horizons afresh
// instead of reading the cache, merges them into public/ephem, and reports each object that moved by more than its
// fit tolerance against the files it replaced. The F2 references (testdata/reference) of the same objects are recorded
// afresh with them (T-297), so ephem:check judges each new prediction by the Horizons solution it came from. The scheduled workflow (.github/workflows/refresh.yml) runs this,
// refreshes the CelesTrak elements (VN-DAT-009) and opens a pull request with the report as its body.
//
//   npm run ephem:refresh [-- --report=refresh-report.md] [--ids=-170,-61] [--budget=N] [--now=2026-12-09]

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateFile } from "../../src/core/ephem/ephemeris.ts";
import { findSegment, readEphemeris, type EphemerisFile } from "../../src/core/ephem/format.ts";
import type { RefreshFile, RefreshRecord } from "../../src/core/ephem/provenance.ts";
import { J2000_JD, SECONDS_PER_DAY } from "../../src/core/time/scales.ts";
import { recordSpacecraftReferences } from "./check.ts";
import { HorizonsClient } from "./client.ts";
import {
  generate,
  heliocentricSpacecraft,
  mergeFiles,
  stableStringify,
  type BodiesFile,
  type Fetcher,
} from "./main.ts";
import type { OrbitersFile } from "./orbiters.ts";

/** The manifest fields the refresh reads. */
export interface RefreshObject {
  id: number;
  name: string;
  /** UTC date (YYYY-MM-DD) its Horizons responses were retrieved. */
  retrieved?: string;
  center?: number;
  tolerance_km?: number;
  coverage?: { start: number; end: number };
  chunks?: Array<{ file: string; center?: number; coverage: { start: number; end: number } }>;
}

export interface RefreshManifest {
  format_version: number;
  objects: RefreshObject[];
}

const YEAR_S = 365.25 * SECONDS_PER_DAY;

/** Spacecraft (negative IDs) whose stored coverage ends after `now - 1 year` (TDB s): the ones still predicted. */
export function activeSpacecraft(manifest: { objects: RefreshObject[] }, now: number): number[] {
  return manifest.objects
    .filter((o) => o.id < 0 && o.coverage !== undefined && o.coverage.end >= now - YEAR_S)
    .map((o) => o.id)
    .sort((a, b) => a - b);
}

export interface MoveRow {
  id: number;
  name: string;
  /** Largest position difference (km) where both versions cover the time, and its epoch (TDB s). */
  maxKm: number;
  epoch: number;
  toleranceKm: number;
  moved: boolean;
  oldEnd: number | null;
  newEnd: number | null;
  /** Sample times both versions cover with the same centre. */
  samples: number;
}

/** Default sampling step of the comparison: 6 hours. */
export const COMPARE_STEP_S = 6 * 3600;

type Load = (file: string) => Uint8Array;

function opener(load: Load): (file: string) => EphemerisFile {
  const parsed = new Map<string, EphemerisFile>();
  return (file) => {
    let f = parsed.get(file);
    if (!f) {
      const b = load(file);
      f = readEphemeris(b.buffer, b.byteOffset, b.byteLength);
      parsed.set(file, f);
    }
    return f;
  };
}

/**
 * Compares two versions of one object: the position (relative to each chunk's centre) every `step` seconds over the
 * span both cover, where both use the same centre. An object moved when the largest difference exceeds its
 * tolerance, or when its coverage end changed (a mission extended or ended).
 */
export function compareObject(
  before: RefreshObject,
  loadBefore: Load,
  after: RefreshObject,
  loadAfter: Load,
  step = COMPARE_STEP_S,
): MoveRow {
  const fb = opener(loadBefore);
  const fa = opener(loadAfter);
  const tol = after.tolerance_km ?? before.tolerance_km ?? 50;
  const chunkAt = (o: RefreshObject, open: (f: string) => EphemerisFile, t: number) => {
    for (const c of o.chunks ?? []) {
      if (t < c.coverage.start || t > c.coverage.end) continue;
      const f = open(c.file);
      if (findSegment(f, t) >= 0) return { f, center: c.center ?? o.center };
    }
    return null;
  };
  const row: MoveRow = {
    id: after.id,
    name: after.name,
    maxKm: 0,
    epoch: NaN,
    toleranceKm: tol,
    moved: false,
    oldEnd: before.coverage?.end ?? null,
    newEnd: after.coverage?.end ?? null,
    samples: 0,
  };
  const t0 = Math.max(before.coverage?.start ?? Infinity, after.coverage?.start ?? Infinity);
  const t1 = Math.min(before.coverage?.end ?? -Infinity, after.coverage?.end ?? -Infinity);
  const a = new Float64Array(6);
  const b = new Float64Array(6);
  const n = t1 >= t0 ? Math.ceil((t1 - t0) / step) : -1;
  for (let i = 0; i <= n; i++) {
    const t = Math.min(t0 + i * step, t1);
    const ca = chunkAt(after, fa, t);
    const cb = chunkAt(before, fb, t);
    if (!ca || !cb || ca.center !== cb.center) continue;
    evaluateFile(ca.f, t, a, 0);
    evaluateFile(cb.f, t, b, 0);
    const d = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    if (row.samples === 0 || d > row.maxKm) {
      row.maxKm = d;
      row.epoch = t;
    }
    row.samples++;
  }
  row.moved = row.maxKm > tol || row.oldEnd !== row.newEnd;
  return row;
}

const iso = (t: number): string => {
  const ms = (J2000_JD - 2440587.5) * 86400000 + t * 1000;
  return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
};

/** The pull request body: the objects that moved first, then the rest, one table row each. */
export function refreshReport(rows: readonly MoveRow[], retrieved: string): string {
  const sorted = [...rows].sort((x, y) => Number(y.moved) - Number(x.moved) || x.id - y.id);
  const moved = rows.filter((r) => r.moved).length;
  const line = (r: MoveRow): string =>
    `| ${r.id} | ${r.name} | ${r.maxKm.toFixed(3)} | ${Number.isNaN(r.epoch) ? "-" : iso(r.epoch)} | ${r.toleranceKm} | ${
      r.oldEnd === r.newEnd
        ? "same"
        : `${r.oldEnd === null ? "-" : iso(r.oldEnd)} -> ${r.newEnd === null ? "-" : iso(r.newEnd)}`
    } | ${r.moved ? "**moved**" : "no"} |`;
  return [
    "## Ephemeris refresh (VN-DAT-006)",
    "",
    `Horizons asked afresh on ${retrieved} for the ${rows.length} spacecraft still predicted; ${moved} moved by more than the fit tolerance or changed coverage.`,
    "Differences are positions relative to each chunk's centre, sampled every 6 h over the span both versions cover (TDB).",
    "",
    "| ID | Object | max difference (km) | at (TDB) | tolerance (km) | coverage end | moved |",
    "|---|---|---|---|---|---|---|",
    ...sorted.map(line),
    "",
  ].join("\n");
}

/**
 * T-277 (VN-INF-023): public/ephem/refresh.json, the last comparison of each object, which the info panel shows. The
 * objects of this run replace their entries in `previous`; the others keep the refresh they last had.
 */
export function refreshRecords(previous: RefreshFile, rows: readonly MoveRow[], retrieved: string): string {
  const fresh = new Set(rows.map((r) => r.id));
  const objects: RefreshRecord[] = [
    ...previous.objects.filter((r) => !fresh.has(r.id)),
    ...rows.map((r) => ({
      id: r.id,
      retrieved,
      max_km: r.samples > 0 ? Number(r.maxKm.toFixed(3)) : null,
      epoch: r.samples > 0 ? r.epoch : null,
    })),
  ].sort((a, b) => a.id - b.id);
  return stableStringify({ objects });
}

/**
 * T-297 (D-051): the F2 files of the refreshed objects, asked of the same Horizons solutions at the epochs `manifest`
 * (the refreshed one) gives, which the fit does not sample. References of objects not refreshed stay as they are.
 */
export async function refreshReferences(
  manifest: Parameters<typeof recordSpacecraftReferences>[0],
  ids: readonly number[],
  client: Fetcher,
): Promise<Map<string, string>> {
  const files = await recordSpacecraftReferences(
    { objects: manifest.objects.filter((o) => ids.includes(o.id)) },
    client,
  );
  for (const id of ids) if (!files.has(`${id}.json`)) throw new Error(`no references recorded for ${id}`);
  return files;
}

/** VN-DOC-002: docs/DATA_SOURCES.md with this refresh's retrieval date(s) added to the end of the Horizons row. */
export function creditRefresh(doc: string, dates: readonly string[]): string {
  const lines = doc.split("\n");
  const i = lines.findIndex((l) => l.startsWith("| NASA/JPL Horizons, Solar System Dynamics"));
  if (i < 0) throw new Error("docs/DATA_SOURCES.md has no JPL Horizons row");
  for (const d of [...new Set(dates)].sort()) {
    if (!lines[i]!.includes(d)) lines[i] = lines[i]!.replace(/ \|\s*$/, `; predicted spacecraft refreshed ${d} |`);
  }
  return lines.join("\n");
}

async function main(): Promise<void> {
  const arg = (name: string): string | undefined =>
    process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const read = (p: string) => JSON.parse(readFileSync(join(root, p), "utf8")) as unknown;
  const out = resolve(root, "public/ephem");
  const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as RefreshManifest;
  const nowDate = arg("now") ?? new Date().toISOString().slice(0, 10);
  const now = Date.parse(`${nowDate}T00:00:00Z`) / 1000 - (J2000_JD - 2440587.5) * SECONDS_PER_DAY;
  const ids = arg("ids")?.split(",").map(Number) ?? activeSpacecraft(manifest, now);
  if (ids.length === 0) throw new Error("no spacecraft to refresh");
  console.error(`refreshing ${ids.length} spacecraft: ${ids.join(",")}`);
  const budget = arg("budget");
  const client = new HorizonsClient({
    cacheDir: join(root, ".cache/horizons"),
    refresh: true,
    ...(budget ? { budget: Number(budget) } : {}),
  });
  const files = await generate({
    bodies: read("data/bodies.json") as BodiesFile,
    only: ids,
    client,
    spacecraft: heliocentricSpacecraft(read("data/catalog.json") as Parameters<typeof heliocentricSpacecraft>[0]),
    orbiters: read("data/orbiters.json") as OrbitersFile,
    moons: read("data/moons.json") as OrbitersFile,
    log: (line) => console.error(line),
  });
  const after = JSON.parse(new TextDecoder().decode(files.get("manifest.json")!)) as RefreshManifest;
  const byId = new Map(manifest.objects.map((o) => [o.id, o]));
  const rows = after.objects
    .filter((o) => ids.includes(o.id))
    .map((o) =>
      compareObject(
        byId.get(o.id) ?? { id: o.id, name: o.name },
        (f) => readFileSync(join(out, f)),
        o,
        (f) => files.get(f)!,
      ),
    );
  // Before anything is written, so a failed request leaves the ephemerides and their references as they were.
  console.error("recording their references");
  const references = await refreshReferences(after, ids, client);
  for (const [name, text] of references) writeFileSync(join(root, "testdata/reference", name), text);
  // Merge: drop the refreshed objects' old chunk files, write the new ones and the merged manifest and index.
  for (const id of ids) {
    for (const c of byId.get(id)?.chunks ?? []) if (!files.has(c.file)) rmSync(join(out, c.file), { force: true });
  }
  const merged = mergeFiles(manifest as Parameters<typeof mergeFiles>[0], files);
  for (const [rel, bytes] of merged) {
    const p = join(out, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, bytes);
  }
  const recordsPath = join(out, "refresh.json");
  const previous = JSON.parse(readFileSync(recordsPath, "utf8")) as RefreshFile;
  writeFileSync(recordsPath, refreshRecords(previous, rows, nowDate));
  const credits = join(root, "docs/DATA_SOURCES.md");
  const dates = after.objects.flatMap((o) => (ids.includes(o.id) && o.retrieved ? [o.retrieved] : []));
  writeFileSync(credits, creditRefresh(readFileSync(credits, "utf8"), dates));
  const report = refreshReport(rows, nowDate);
  const reportPath = arg("report");
  if (reportPath) writeFileSync(resolve(reportPath), report);
  process.stdout.write(report);
  console.error(`ephem:refresh: ${client.requests} requests; ${rows.filter((r) => r.moved).length} moved`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    await main();
  } catch (e) {
    console.error(`ephem:refresh: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
