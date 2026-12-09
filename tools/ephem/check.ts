// VN-EPH-008: `npm run ephem:check`. Compares every generated ephemeris with Horizons reference samples (F2,
// testdata/reference) at epochs the fit never saw (scattered, not on the 6 h sample grid), prints one row per object
// (max error, its epoch, tolerance, pass) and exits non-zero when any object is over tolerance, has no reference,
// or has reference epochs outside its coverage (unless --partial).
//
//   npm run ephem:check [-- --partial] [--dir=public/ephem]
//   npm run ephem:check -- --record      (records F2 through the polite client; the only live step)

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateFile } from "../../src/core/ephem/ephemeris.ts";
import { findSegment, readEphemeris, type EphemerisFile } from "../../src/core/ephem/format.ts";
import { J2000_JD } from "../../src/core/time/scales.ts";
import { HorizonsClient } from "./client.ts";
import { canonicalQuery, parseVectors, vectorParamsAt, type VectorRecord } from "./horizons.ts";
import { horizonsCommand, stableStringify, yearStart, type BodiesFile, type Fetcher } from "./main.ts";

/** F2 epochs per body over 1900-2100: about five per decade chunk. */
export const REFERENCE_EPOCHS = 100;
export const TLIST_BATCH = 40;

export interface ReferenceSample {
  /** JD TDB text as Horizons printed it. */
  jd: string;
  /** TDB seconds since J2000. */
  t: number;
  x: number;
  y: number;
  z: number;
  /** T-113: the centre this sample is relative to, when it is not the file's. */
  center?: number;
}

export interface ReferenceFile {
  id: number;
  center: number;
  query: string;
  retrieved: string;
  source: string;
  samples: ReferenceSample[];
}

interface ManifestObject {
  id: number;
  name: string;
  origin?: boolean;
  center?: number;
  tolerance_km?: number;
  /** `center`: T-113, a chunk stored about another centre than the object's (Cassini's heliocentric cruise). */
  chunks?: Array<{ file: string; coverage: { start: number; end: number }; center?: number }>;
}

export interface Manifest {
  objects: ManifestObject[];
}

export interface CheckRow {
  id: number;
  name: string;
  /** Reference samples compared. */
  checked: number;
  /** Reference samples outside the generated coverage. */
  uncovered: number;
  maxErrorKm: number;
  /** JD TDB text of the worst sample. */
  worstJd: string;
  toleranceKm: number;
  pass: boolean;
  note: string;
}

/** Compares each non-origin object in the manifest with its reference samples. */
export function checkEphemerides(
  manifest: Manifest,
  loadChunk: (file: string) => Uint8Array,
  references: readonly ReferenceFile[],
  options: { partial?: boolean } = {},
): CheckRow[] {
  const refs = new Map(references.map((r) => [r.id, r]));
  const out = new Float64Array(6);
  const byId = new Map(manifest.objects.map((o) => [o.id, o]));
  const parsed = new Map<string, EphemerisFile>();
  const fileOf = (file: string): EphemerisFile => {
    let f = parsed.get(file);
    if (!f) {
      const b = loadChunk(file);
      f = readEphemeris(b.buffer, b.byteOffset, b.byteLength);
      parsed.set(file, f);
    }
    return f;
  };
  /** Heliocentric position of an object at t through each chunk's centre, or null outside its coverage. */
  const helio = (id: number, t: number): [number, number, number] | null => {
    const o = byId.get(id);
    if (!o || o.origin) return [0, 0, 0];
    const c = (o.chunks ?? []).find((x) => findSegment(fileOf(x.file), t) >= 0);
    if (!c) return null;
    const s = new Float64Array(6);
    evaluateFile(fileOf(c.file), t, s, 0);
    const p = helio(c.center ?? o.center!, t);
    return p ? [s[0]! + p[0], s[1]! + p[1], s[2]! + p[2]] : null;
  };
  const rows: CheckRow[] = [];
  for (const o of [...manifest.objects].sort((a, b) => a.id - b.id)) {
    if (o.origin) continue;
    const row: CheckRow = {
      id: o.id,
      name: o.name,
      checked: 0,
      uncovered: 0,
      maxErrorKm: 0,
      worstJd: "",
      toleranceKm: o.tolerance_km ?? 0,
      pass: false,
      note: "",
    };
    rows.push(row);
    const ref = refs.get(o.id);
    if (!ref) {
      row.note = "no reference samples";
      continue;
    }
    if (ref.center !== o.center) {
      row.note = `reference centre ${ref.center} is not ${o.center}`;
      continue;
    }
    const chunks = (o.chunks ?? []).map((c) => ({ c, f: fileOf(c.file) }));
    for (const s of ref.samples) {
      const hit = chunks.find((x) => findSegment(x.f, s.t) >= 0);
      if (!hit) {
        row.uncovered++;
        continue;
      }
      evaluateFile(hit.f, s.t, out, 0);
      const stored = hit.c.center ?? o.center!;
      const about = s.center ?? ref.center;
      if (stored !== about) {
        // Stored about another centre than the reference's: compared through both.
        const a = helio(stored, s.t);
        const b = helio(about, s.t);
        if (!a || !b) {
          row.uncovered++;
          continue;
        }
        for (let k = 0; k < 3; k++) out[k] = out[k]! + a[k]! - b[k]!;
      }
      const e = Math.hypot(out[0]! - s.x, out[1]! - s.y, out[2]! - s.z);
      row.checked++;
      if (e > row.maxErrorKm || row.worstJd === "") {
        row.maxErrorKm = Math.max(e, row.maxErrorKm);
        row.worstJd = s.jd;
      }
    }
    const within = row.maxErrorKm <= row.toleranceKm;
    if (row.checked === 0) row.note = "no reference epoch inside coverage";
    else if (row.uncovered > 0 && !options.partial) row.note = `${row.uncovered} reference epochs outside coverage`;
    else if (!within) row.note = "over tolerance";
    row.pass = row.checked > 0 && within && (row.uncovered === 0 || options.partial === true);
  }
  return rows;
}

/** The accuracy table (Markdown, so the release notes can quote it, VN-EPH-008). */
export function formatTable(rows: readonly CheckRow[]): string {
  const lines = [
    "| Object | ID | Samples | Max error (km) | At JD TDB | Tolerance (km) | Result |",
    "|---|---|---|---|---|---|---|",
    ...rows.map(
      (r) =>
        `| ${r.name} | ${r.id} | ${r.checked}${r.uncovered ? ` (+${r.uncovered} outside)` : ""} | ` +
        `${r.checked ? r.maxErrorKm.toFixed(3) : "-"} | ${r.worstJd || "-"} | ${r.toleranceKm} | ` +
        `${r.pass ? "pass" : `FAIL${r.note ? `: ${r.note}` : ""}`} |`,
    ),
  ];
  return `${lines.join("\n")}\n`;
}

/** Deterministic reference epochs for one body: scattered over the coverage, off the fitting grid. */
export function referenceEpochs(id: number, fromYear: number, toYear: number, count: number): string[] {
  let state = (Math.abs(id) * 2654435761) >>> 0 || 1;
  const next = (): number => {
    // xorshift32: seeded, reproducible (VN-GEN-010)
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 2 ** 32;
  };
  const a = J2000_JD + yearStart(fromYear) / 86400;
  const b = J2000_JD + yearStart(toYear) / 86400;
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    // Stratified so the whole span is covered; 1e-6 day resolution; nudged off the 6 h grid.
    let jd = a + ((b - a) * (k + next())) / count;
    jd = Math.round(jd * 1e6) / 1e6;
    if (Math.abs(jd * 8 - Math.round(jd * 8)) < 1e-3) jd += 0.013;
    if (jd >= b) jd = b - 0.37;
    out.push(jd.toFixed(6));
  }
  return out;
}

/** F2 epochs per heliocentric spacecraft scattered over its coverage, plus this many around refined windows. */
export const SPACECRAFT_EPOCHS = 60;
export const SPACECRAFT_FLYBY_EPOCHS = 60;

interface SpacecraftObject {
  id: number;
  kind?: string;
  center?: number;
  coverage?: { start: number; end: number };
  refined?: Array<{ t0: number; t1: number; step_minutes: number }>;
  chunks?: Array<{ coverage: { start: number; end: number }; center?: number }>;
}

/**
 * The centre a reference epoch is asked about: that of the chunk it falls in. Horizons' Cassini and Galileo
 * trajectories were solved with older planetary ephemerides, so their planet-centred and Sun-centred vectors disagree
 * by 350 to 740 km in the cruise years (measured against Horizons' own 699 and 599, T-113); a chunk can agree only
 * with the vectors it was fitted to.
 */
export function epochCenter(o: SpacecraftObject, jd: string): number {
  const t = (Number(jd) - J2000_JD) * 86400;
  const c = (o.chunks ?? []).find((x) => t >= x.coverage.start && t < x.coverage.end);
  return c?.center ?? o.center ?? 10;
}

/**
 * Reference epochs for a spacecraft (VN-EPH-008): stratified over its coverage like the bodies', plus epochs inside
 * the windows the fit refined (launch, flybys, perihelia), where an error is most likely. Deterministic, sorted,
 * off the sampling grids, strictly inside the coverage.
 */
export function spacecraftEpochs(o: SpacecraftObject, scattered: number, flyby: number): string[] {
  const a = J2000_JD + o.coverage!.start / 86400;
  const b = J2000_JD + o.coverage!.end / 86400;
  const out = new Set<string>();
  const add = (jd: number): void => {
    let x = Math.round(jd * 1e6) / 1e6;
    if (Math.abs(x * 288 - Math.round(x * 288)) < 1e-2) x += 0.000731; // off the 5 min grid
    if (x > a && x < b) out.add(x.toFixed(6));
  };
  const span = b - a;
  for (let k = 0; k < scattered; k++) add(a + (span * (k + 0.5 + 0.37 * Math.sin(o.id * 7.1 + k))) / scattered);
  // The finest windows first: they are where the trajectory bends most.
  const windows = [...(o.refined ?? [])].sort((x, y) => x.step_minutes - y.step_minutes || x.t0 - y.t0);
  const per = Math.max(1, Math.floor(flyby / Math.max(1, windows.length)));
  let left = flyby;
  for (const w of windows) {
    for (let k = 0; k < per && left > 0; k++, left--) {
      add(J2000_JD + (w.t0 + ((w.t1 - w.t0) * (k + 0.5)) / per + 97) / 86400);
    }
    if (left <= 0) break;
  }
  return [...out].sort();
}

/** Fetches F2 for the spacecraft named in the manifest (heliocentric and orbiters) and the moons (T-112). */
export async function recordSpacecraftReferences(
  manifest: { objects: SpacecraftObject[] },
  client: Fetcher,
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const o of [...manifest.objects].sort((x, y) => x.id - y.id)) {
    if ((o.kind !== "spacecraft" && o.kind !== "moon") || !o.coverage) continue;
    const jds = spacecraftEpochs(o, SPACECRAFT_EPOCHS, SPACECRAFT_FLYBY_EPOCHS);
    files.set(
      `${o.id}.json`,
      await recordOne(o.id, o.center ?? 10, jds, client, String(o.id), (jd) => epochCenter(o, jd)),
    );
  }
  return files;
}

async function recordOne(
  id: number,
  center: number,
  jds: readonly string[],
  client: Fetcher,
  command = String(id),
  centerOf: (jd: string) => number = () => center,
): Promise<string> {
  const params = vectorParamsAt(command, `500@${center}`, jds);
  const records: VectorRecord[] = [];
  const retrieved: string[] = [];
  const sources = new Set<string>();
  const about = jds.map(centerOf);
  for (let k = 0; k < jds.length;) {
    // A batch is a run of epochs about one centre, TLIST_BATCH at most.
    let n = 1;
    while (n < TLIST_BATCH && k + n < jds.length && about[k + n] === about[k]) n++;
    const batch = jds.slice(k, k + n);
    k += n;
    const res = await client.get(vectorParamsAt(command, `500@${about[k - 1]!}`, batch));
    const v = parseVectors(res.body, res.query);
    if (v.records.length !== batch.length || v.records.some((r, i) => r.jd !== `${batch[i]}000`)) {
      throw new Error(
        `reference records for ${id} do not match the ${batch.length} epochs asked (query: ${res.query})`,
      );
    }
    records.push(...v.records);
    retrieved.push(res.retrieved);
    sources.add(v.header.source);
  }
  const ref: ReferenceFile = {
    id,
    center,
    query: canonicalQuery({ ...params, TLIST: `(${jds.length} epochs in requests of ${TLIST_BATCH}, listed below)` }),
    retrieved: retrieved.sort().at(-1)!,
    source: [...sources].sort().join("; "),
    samples: records.map((r, i) => ({
      jd: r.jd,
      t: r.t,
      x: r.x,
      y: r.y,
      z: r.z,
      ...(about[i] === center ? {} : { center: about[i]! }),
    })),
  };
  return stableStringify(ref);
}

/** Fetches F2 for every non-origin body: one listed-epoch query each. */
export async function recordReferences(
  bodies: BodiesFile,
  client: Fetcher,
  count: number,
): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const b of [...bodies.bodies].sort((x, y) => x.id - y.id)) {
    if (b.origin) continue;
    const jds = referenceEpochs(b.id, b.from_year ?? bodies.coverage.from_year, bodies.coverage.to_year, count);
    // At most TLIST_BATCH epochs per request: a longer GET URL is refused (HTTP 502).
    files.set(`${b.id}.json`, await recordOne(b.id, b.center!, jds, client, horizonsCommand(b)));
  }
  return files;
}

async function main(): Promise<number> {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const refDir = join(root, "testdata/reference");
  if (process.argv.includes("--record")) {
    const bodies = JSON.parse(readFileSync(join(root, "data/bodies.json"), "utf8")) as BodiesFile;
    const client = new HorizonsClient({ cacheDir: join(root, ".cache/horizons"), budget: 250 });
    const files = await recordReferences(bodies, client, REFERENCE_EPOCHS);
    const manifestFile = join(root, "public/ephem/manifest.json");
    if (existsSync(manifestFile)) {
      const sc = await recordSpacecraftReferences(JSON.parse(readFileSync(manifestFile, "utf8")), client);
      for (const [k, v] of sc) files.set(k, v);
    }
    mkdirSync(refDir, { recursive: true });
    for (const [name, text] of files) writeFileSync(join(refDir, name), text);
    console.error(
      `recorded ${files.size} reference files; ${client.requests} requests, ${client.cacheHits} cache hits`,
    );
    return 0;
  }
  const dirArg = process.argv.find((a) => a.startsWith("--dir="))?.slice(6);
  const dir = resolve(root, dirArg ?? "public/ephem");
  const manifestPath = join(dir, "manifest.json");
  if (!existsSync(manifestPath)) {
    console.error(`ephem:check: no ${manifestPath}; run npm run ephem first`);
    return 1;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  const refs = existsSync(refDir)
    ? readdirSync(refDir)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => JSON.parse(readFileSync(join(refDir, f), "utf8")) as ReferenceFile)
    : [];
  const rows = checkEphemerides(manifest, (f) => readFileSync(join(dir, f)), refs, {
    partial: process.argv.includes("--partial"),
  });
  process.stdout.write(formatTable(rows));
  const failed = rows.filter((r) => !r.pass);
  console.error(
    failed.length
      ? `ephem:check: ${failed.length} of ${rows.length} objects FAIL`
      : `ephem:check: all ${rows.length} objects pass`,
  );
  return failed.length || rows.length === 0 ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(`ephem:check: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    },
  );
}
