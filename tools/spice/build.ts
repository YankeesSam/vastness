// T-106 (VN-EXT-011): builds public/attitude (one compact attitude track per spacecraft, src/core/attitude/track.ts,
// and index.json) from the public NAIF SPICE kernels data/attitude.json lists. Kernels are downloaded one at a time
// (1 s apart, project User-Agent) into .cache/spice, checked against the SHA-256 recorded in the index, read without
// CSPICE (tools/spice/daf.ts, ck.ts, sclk.ts), and the frame kernel is checked to define the body frame and clock
// the configuration names.
//   npm run attitude [-- --offline] | -- --check (verify public/attitude against its index, no network)

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { ckSegments } from "./ck.ts";
import { readDaf } from "./daf.ts";
import { numbers, readTextKernel } from "./kernel.ts";
import { readSclk } from "./sclk.ts";
import { buildTrack, sampleRuns } from "./track.ts";

const USER_AGENT = "vastness-attitude-fetch (+https://github.com/YankeesSam/vastness)";
export const CREDIT = "Spacecraft attitude from NASA/JPL NAIF SPICE C-kernels (https://naif.jpl.nasa.gov/)";

type Axis = [number, number, number];
interface AxisPair {
  model: Axis;
  body: Axis;
  what: string;
}

export interface CraftConfig {
  ids: number[];
  model: string;
  body: { frame: string; id: number };
  sclk_id: number;
  kernels: { ck: string; fk: string; sclk: string };
  turn: { primary: AxisPair; secondary: AxisPair };
  note: string;
}

export interface AttitudeConfig {
  max_bytes: number;
  tolerance_deg: number;
  craft: Record<string, CraftConfig>;
}

export interface KernelEntry {
  url: string;
  bytes: number;
  sha256: string;
  retrieved: string;
}

export interface AttitudeEntry {
  file: string;
  ids: number[];
  model: string;
  body_frame: string;
  body_id: number;
  /** Model axis to body axis, twice: the fixed turn from the model to the body frame. */
  turn: { primary: AxisPair; secondary: AxisPair };
  bytes: number;
  sha256: string;
  keys: number;
  records: number;
  max_error_deg: number;
  /** Covered spans, TDB s past J2000 (outside them the conventional attitude applies). */
  runs: [number, number][];
  kernels: KernelEntry[];
  note: string;
}

export interface AttitudeIndex {
  credit: string;
  licence: "NAIF SPICE kernels: public, US Government work; NAIF asks that the kernels' producers be credited (https://naif.jpl.nasa.gov/naif/credit.html), named in each note";
  tolerance_deg: number;
  craft: Record<string, AttitudeEntry>;
}

const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** Problems with one track file against its entry; empty when it matches. */
export function verifyTrack(e: AttitudeEntry, b: Uint8Array): string[] {
  const out: string[] = [];
  if (sha(b) !== e.sha256) out.push(`${e.file}: sha256 ${sha(b)}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  return out;
}

let lastStart = 0;

async function download(
  url: string,
  dir: string,
  offline: boolean,
  known?: KernelEntry,
): Promise<KernelEntry & { data: Buffer }> {
  const file = `${dir}/${url.split("/").at(-1)}`;
  const meta = `${file}.meta.json`;
  if (!existsSync(file) || !existsSync(meta)) {
    if (offline) throw new Error(`${url}: offline and not cached`);
    const wait = lastStart + 1000 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastStart = Date.now();
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(600_000) });
    if (res.status !== 200) throw new Error(`${url}: HTTP ${res.status}`);
    const b = Buffer.from(await res.arrayBuffer());
    const retrieved = new Date(res.headers.get("date") ?? Date.now()).toISOString().slice(0, 10);
    writeFileSync(file, b);
    writeFileSync(meta, `${JSON.stringify({ url, retrieved })}\n`);
  }
  const data = readFileSync(file);
  const m = JSON.parse(readFileSync(meta, "utf8")) as { url: string; retrieved: string };
  if (m.url !== url) throw new Error(`${file}: cached from ${m.url}, wanted ${url}`);
  const entry = { url, bytes: data.length, sha256: sha(data), retrieved: m.retrieved };
  if (known && known.url === url && known.sha256 !== entry.sha256)
    throw new Error(`${url}: the kernel changed (${entry.sha256}, recorded ${known.sha256})`);
  return { ...entry, data };
}

/** The frame kernel must define `frame` as `id`, with its C-kernel times on clock `sclk`. */
export function checkFrame(fk: string, frame: string, id: number, sclk: number): void {
  const pool = readTextKernel(fk);
  const got = numbers(pool, `FRAME_${frame}`)[0];
  if (got !== id) throw new Error(`frame kernel: FRAME_${frame} is ${got}, expected ${id}`);
  const clock = numbers(pool, `CK_${id}_SCLK`)[0];
  if (clock !== sclk) throw new Error(`frame kernel: CK_${id}_SCLK is ${clock}, expected ${sclk}`);
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const indexPath = path("public/attitude/index.json");
  const old = existsSync(indexPath) ? (JSON.parse(readFileSync(indexPath, "utf8")) as AttitudeIndex) : null;
  if (process.argv.includes("--check")) {
    const problems = Object.values(old!.craft).flatMap((e) =>
      verifyTrack(e, readFileSync(path(`public/attitude/${e.file}`))),
    );
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`attitude: ${Object.keys(old!.craft).length} ok`);
    return;
  }
  const offline = process.argv.includes("--offline");
  const config = JSON.parse(readFileSync(path("data/attitude.json"), "utf8")) as AttitudeConfig;
  mkdirSync(path(".cache/spice"), { recursive: true });
  mkdirSync(path("public/attitude"), { recursive: true });
  const craft: Record<string, AttitudeEntry> = {};
  for (const [name, c] of Object.entries(config.craft)) {
    const known = new Map(old?.craft[name]?.kernels.map((k) => [k.url, k]));
    const get = (url: string) => download(url, path(".cache/spice"), offline, known.get(url));
    const ck = await get(c.kernels.ck);
    const fk = await get(c.kernels.fk);
    const sclk = await get(c.kernels.sclk);
    checkFrame(fk.data.toString("latin1"), c.body.frame, c.body.id, c.sclk_id);
    const segments = ckSegments(readDaf(new Uint8Array(ck.data)));
    const runs = sampleRuns(segments, c.body.id, readSclk(sclk.data.toString("latin1"), c.sclk_id));
    const t = buildTrack(c.body.id, runs, config.tolerance_deg);
    if (t.bytes.length > config.max_bytes) throw new Error(`${name}: ${t.bytes.length} bytes over ${config.max_bytes}`);
    if (!(t.maxErrorDeg <= config.tolerance_deg))
      throw new Error(`${name}: error ${t.maxErrorDeg} deg over ${config.tolerance_deg}`);
    const file = `${name}.bin`;
    writeFileSync(path(`public/attitude/${file}`), t.bytes);
    craft[name] = {
      file,
      ids: c.ids,
      model: c.model,
      body_frame: c.body.frame,
      body_id: c.body.id,
      turn: c.turn,
      bytes: t.bytes.length,
      sha256: sha(t.bytes),
      keys: t.keys,
      records: t.records,
      max_error_deg: Math.round(t.maxErrorDeg * 1e4) / 1e4,
      runs: runs.map((r) => [r.times[0]!, r.times.at(-1)!]),
      kernels: [ck, fk, sclk].map(({ url, bytes, sha256, retrieved }) => ({ url, bytes, sha256, retrieved })),
      note: c.note,
    };
    console.log(
      `${name}: ${t.records} records in ${t.runs} runs -> ${t.keys} keys, ${t.bytes.length} bytes, max ${t.maxErrorDeg.toFixed(4)} deg`,
    );
  }
  const index: AttitudeIndex = {
    credit: CREDIT,
    licence:
      "NAIF SPICE kernels: public, US Government work; NAIF asks that the kernels' producers be credited (https://naif.jpl.nasa.gov/naif/credit.html), named in each note",
    tolerance_deg: config.tolerance_deg,
    craft,
  };
  writeFileSync(indexPath, stableStringify(index));
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
