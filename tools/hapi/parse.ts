// T-109 (VN-EXT-013): NASA CDAWeb HAPI (https://cdaweb.gsfc.nasa.gov/hapi) CSV to the in-situ files. Each dataset
// is asked for over its span in requests of a few years, its parameters in the dataset's own order (HAPI refuses
// others); rows are UTC time then one column per parameter, the dataset's fill value marking a missing measurement.
// Each series is the mean of the measurements in each bin (UTC, bin_hours long), to 3 significant figures.
// T-115..T-117: each entry names its HAPI server (data/insitu.json `servers`: CDAWeb, NASA PDS PPI, CDPP AMDA);
// HAPI 3 servers are asked with dataset/start/stop, HAPI 2 with id/time.min/time.max. Each parameter keeps its own
// fill value; a vector parameter (size [3]) is read as its magnitude. An entry may add `more` datasets whose
// parameters feed the same series (Galileo: cruise averages, then the Jupiter magnetospheric survey).

import type { InsituEvent, InsituFile, InsituSeries } from "../../src/core/insitu/types.ts";

export interface HapiServer {
  url: string;
  /** Major HAPI version: "2" or "3". */
  hapi: string;
  name: string;
  credit: string;
  /** T-133: the server refuses any request reaching outside the dataset's /info range (AMDA, HAPI 1405), so
   * requests are clamped to it. */
  clamp?: boolean;
}

export interface MoreDataset {
  server?: string;
  dataset: string;
  start: string;
  stop: string;
  chunk_days?: number;
  /** Spans ([start, stop), HAPI times) not asked for: the server answers HTTP 500 to any request touching them. */
  skip?: Array<[string, string]>;
  /** Series key to this dataset's parameter. */
  params: Record<string, string>;
}

export interface InsituChoice {
  craft: number;
  file: string;
  /** Key in `servers`; CDAWeb when absent. */
  server?: string;
  /** Overrides the server's credit line. */
  credit?: string;
  /** Request span; four years when absent. */
  chunk_days?: number;
  more?: MoreDataset[];
  dataset: string;
  /** UTC dates, stop exclusive. */
  start: string;
  stop: string;
  bin_hours: number;
  window_days: number;
  /** drop_zero: a reading of exactly 0 is below the dataset's resolution, so missing (Pioneer densities, 0.1 cm⁻³). */
  series: Array<{ param: string; label: string; units: string; log: boolean; drop_zero?: boolean }>;
  events: InsituEvent[];
}

export interface HapiInfo {
  startDate?: string;
  stopDate?: string;
  parameters: Array<{ name: string; fill?: string | null; size?: number[] }>;
}

/** The wanted parameters in the dataset's order. */
export function orderedParams(info: HapiInfo, wanted: readonly string[]): string[] {
  const names = info.parameters.map((p) => p.name);
  for (const w of wanted) if (!names.includes(w)) throw new Error(`HAPI dataset has no parameter ${w}`);
  return names.filter((n) => wanted.includes(n));
}

export interface HapiRow {
  /** ms since the Unix epoch (UTC). */
  t: number;
  /** One per parameter, NaN where missing. */
  v: number[];
}

/** The parameters' CSV column counts and fill values (NaN where none), in the given order. */
export function columns(info: HapiInfo, params: readonly string[]): { widths: number[]; fills: number[] } {
  const ps = params.map((n) => info.parameters.find((p) => p.name === n)!);
  return {
    widths: ps.map((p) => (p.size ?? [1]).reduce((a, b) => a * b, 1)),
    fills: ps.map((p) => (p.fill === null || p.fill === undefined ? NaN : Number(p.fill))),
  };
}

/** One value per parameter: a vector's magnitude, NaN where any component is missing. */
export function parseHapiCsv(text: string, widths: readonly number[], fills: readonly number[]): HapiRow[] {
  const want = 1 + widths.reduce((a, b) => a + b, 0);
  // A HAPI CSV body ends with a newline; one cut off mid-row (PDS PPI stops long responses) is not data.
  if (text !== "" && !text.endsWith("\n")) throw new Error(`HAPI response is cut off: ...${text.slice(-60)}`);
  const out: HapiRow[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const cells = line.split(",");
    const t = Date.parse(cells[0]!);
    if (cells.length !== want || !Number.isFinite(t)) {
      throw new Error(`HAPI response is not ${widths.length}-parameter CSV: ${line.slice(0, 120)}`);
    }
    const v: number[] = [];
    let c = 1;
    widths.forEach((w, k) => {
      let sq = 0;
      for (let j = 0; j < w; j++) {
        const x = cells[c + j]!.trim() === "" ? NaN : Number(cells[c + j]);
        const missing = !Number.isFinite(x) || x === fills[k] || x <= -1e30;
        sq = missing ? NaN : w === 1 ? x : sq + x * x;
      }
      v.push(w === 1 ? sq : Math.sqrt(sq));
      c += w;
    });
    out.push({ t, v });
  }
  return out;
}

/** Mean per bin of `binHours` from `startMs`, n bins, of column `col` (or of several [rows, col] sources together);
 * null where a bin has no measurement. */
export function binMeans(rows: readonly HapiRow[], startMs: number, binHours: number, n: number, col: number) {
  return binMeansOf([[rows, col]], startMs, binHours, n);
}

export function binMeansOf(
  sources: ReadonlyArray<readonly [readonly HapiRow[], number]>,
  startMs: number,
  binHours: number,
  n: number,
  dropZero = false,
): Array<number | null> {
  const b = new BinSums(startMs, binHours, n);
  for (const [rows, col] of sources) b.add(rows, col, dropZero);
  return b.means();
}

/** Running sums and counts per bin, so rows can be binned a response at a time and dropped. */
class BinSums {
  private readonly sum: Float64Array;
  private readonly count: Uint32Array;
  private readonly step: number;
  private readonly startMs: number;
  private readonly n: number;
  constructor(startMs: number, binHours: number, n: number) {
    this.startMs = startMs;
    this.n = n;
    this.sum = new Float64Array(n);
    this.count = new Uint32Array(n);
    this.step = binHours * 3_600_000;
  }
  add(rows: readonly HapiRow[], col: number, dropZero = false): void {
    for (const r of rows) {
      const i = Math.floor((r.t - this.startMs) / this.step);
      const x = r.v[col]!;
      if (i < 0 || i >= this.n || Number.isNaN(x) || (dropZero && x === 0)) continue;
      this.sum[i] = this.sum[i]! + x;
      this.count[i] = this.count[i]! + 1;
    }
  }
  means(): Array<number | null> {
    return Array.from(this.sum, (s, i) => (this.count[i]! > 0 ? s / this.count[i]! : null));
  }
}

export function round3(x: number): number {
  return x === 0 ? 0 : Number(x.toPrecision(3));
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** [start, stop) split into requests of at most `years` years (or `days` days), as HAPI time strings. */
export function chunks(start: string, stop: string, years: number, days?: number): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let a = Date.parse(`${start}T00:00:00Z`);
  const end = Date.parse(`${stop}T00:00:00Z`);
  while (a < end) {
    const d = new Date(a);
    const next = days ? a + days * 86_400_000 : Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate());
    const b = Math.min(end, next);
    out.push([iso(a), iso(b)]);
    a = b;
  }
  return out;
}

/** The requests with the `skip` spans ([start, stop), HAPI times) cut out: spans the server cannot serve. */
export function skipSpans(
  spans: ReadonlyArray<[string, string]>,
  skip: ReadonlyArray<readonly [string, string]>,
): Array<[string, string]> {
  let out = spans.map(([a, b]) => [Date.parse(a), Date.parse(b)] as [number, number]);
  for (const [sa, sb] of skip.map(([a, b]) => [Date.parse(a), Date.parse(b)])) {
    out = out.flatMap(([a, b]): Array<[number, number]> => {
      if (sb! <= a || sa! >= b) return [[a, b]];
      return [...(sa! > a ? [[a, sa!] as [number, number]] : []), ...(sb! < b ? [[sb!, b] as [number, number]] : [])];
    });
  }
  return out.map(([a, b]) => [iso(a), iso(b)]);
}

/** The requests cut to the dataset's /info range (startDate, stopDate); those wholly outside it dropped. */
export function withinInfo(spans: ReadonlyArray<[string, string]>, info: HapiInfo): Array<[string, string]> {
  const lo = info.startDate ? Date.parse(info.startDate) : -Infinity;
  const hi = info.stopDate ? Date.parse(info.stopDate) : Infinity;
  return spans.flatMap(([a, b]): Array<[string, string]> => {
    const x = Math.max(Date.parse(a), lo);
    const y = Math.min(Date.parse(b), hi);
    return x < y ? [[iso(x), iso(y)]] : [];
  });
}

/** HAPI 3 asks with dataset/start/stop, HAPI 2 with id/time.min/time.max; parameter names are URL-encoded. */
export function hapiDataUrl(
  base: string,
  dataset: string,
  params: readonly string[],
  span: [string, string],
  hapi = "2",
): string {
  const p = params.map(encodeURIComponent).join(",");
  if (hapi.startsWith("3")) {
    return `${base}/data?dataset=${dataset}&start=${span[0]}&stop=${span[1]}&parameters=${p}&format=csv`;
  }
  return `${base}/data?id=${dataset}&time.min=${span[0]}&time.max=${span[1]}&parameters=${p}&format=csv`;
}

export function hapiInfoUrl(base: string, dataset: string, hapi = "2"): string {
  return hapi.startsWith("3") ? `${base}/info?dataset=${dataset}` : `${base}/info?id=${dataset}`;
}

/** One dataset's responses: its /info and its CSV chunks, for the parameters it feeds. */
export interface DatasetResponses {
  info: HapiInfo;
  /** Read once, one chunk at a time, binned as it comes (T-135: the Galileo survey is ~1 GB). */
  csv: Iterable<string>;
  /** Series key to parameter name. */
  params: Record<string, string>;
}

export function buildInsitu(
  c: InsituChoice,
  info: HapiInfo,
  csvChunks: Iterable<string>,
  meta: { retrieved: string; credit: string; source: string },
  more: readonly DatasetResponses[] = [],
): InsituFile {
  const own: Record<string, string> = Object.fromEntries(c.series.map((s) => [s.param, s.param]));
  const all: DatasetResponses[] = [{ info, csv: csvChunks, params: own }, ...more];
  const startMs = Date.parse(`${c.start}T00:00:00Z`);
  const stopMs = Math.max(
    Date.parse(`${c.stop}T00:00:00Z`),
    ...(c.more ?? []).map((m) => Date.parse(`${m.stop}T00:00:00Z`)),
  );
  const stepMs = c.bin_hours * 3_600_000;
  const n = Math.ceil((stopMs - startMs) / stepMs);
  const bins = c.series.map(() => new BinSums(startMs, c.bin_hours, n));
  for (const d of all) {
    const params = orderedParams(d.info, Object.values(d.params));
    const { widths, fills } = columns(d.info, params);
    const feeds = c.series.flatMap((s, k) =>
      d.params[s.param] === undefined ? [] : [[k, params.indexOf(d.params[s.param]!)] as const],
    );
    for (const text of d.csv) {
      const rows = parseHapiCsv(text, widths, fills);
      for (const [k, col] of feeds) bins[k]!.add(rows, col, c.series[k]!.drop_zero);
    }
  }
  const series: InsituSeries[] = c.series.map((s, k) => ({
    key: s.param,
    label: s.label,
    units: s.units,
    log: s.log,
    values: bins[k]!.means().map((v) => (v === null ? null : round3(v))),
  }));
  return {
    craft: c.craft,
    dataset: [c.dataset, ...(c.more ?? []).map((m) => m.dataset)].join(", "),
    ...meta,
    start: iso(startMs),
    stepS: c.bin_hours * 3600,
    windowDays: c.window_days,
    series,
    events: c.events,
  };
}
