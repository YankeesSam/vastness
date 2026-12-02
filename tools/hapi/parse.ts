// T-109 (VN-EXT-013): NASA CDAWeb HAPI (https://cdaweb.gsfc.nasa.gov/hapi) CSV to the in-situ files. Each dataset
// is asked for over its span in requests of a few years, its parameters in the dataset's own order (HAPI refuses
// others); rows are UTC time then one column per parameter, the dataset's fill value marking a missing measurement.
// Each series is the mean of the measurements in each bin (UTC, bin_hours long), to 3 significant figures.

import type { InsituEvent, InsituFile, InsituSeries } from "../../src/core/insitu/types.ts";

export interface InsituChoice {
  craft: number;
  file: string;
  dataset: string;
  /** UTC dates, stop exclusive. */
  start: string;
  stop: string;
  bin_hours: number;
  window_days: number;
  series: Array<{ param: string; label: string; units: string; log: boolean }>;
  events: InsituEvent[];
}

export interface HapiInfo {
  parameters: Array<{ name: string; fill?: string | null }>;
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

export function parseHapiCsv(text: string, nParams: number, fill: number): HapiRow[] {
  const out: HapiRow[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const cells = line.split(",");
    const t = Date.parse(cells[0]!);
    if (cells.length !== nParams + 1 || !Number.isFinite(t)) {
      throw new Error(`HAPI response is not ${nParams}-parameter CSV: ${line.slice(0, 120)}`);
    }
    out.push({
      t,
      v: cells.slice(1).map((c) => {
        const x = Number(c);
        return !Number.isFinite(x) || x === fill || x <= -1e30 ? NaN : x;
      }),
    });
  }
  return out;
}

/** Mean of column `col` per bin of `binHours` from `startMs`, n bins; null where a bin has no measurement. */
export function binMeans(rows: readonly HapiRow[], startMs: number, binHours: number, n: number, col: number) {
  const sum = new Float64Array(n);
  const count = new Uint32Array(n);
  const step = binHours * 3_600_000;
  for (const r of rows) {
    const i = Math.floor((r.t - startMs) / step);
    const x = r.v[col]!;
    if (i < 0 || i >= n || Number.isNaN(x)) continue;
    sum[i] = sum[i]! + x;
    count[i] = count[i]! + 1;
  }
  return Array.from(sum, (s, i) => (count[i]! > 0 ? s / count[i]! : null));
}

export function round3(x: number): number {
  return x === 0 ? 0 : Number(x.toPrecision(3));
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");

/** [start, stop) split into requests of at most `years` years, as HAPI time strings. */
export function chunks(start: string, stop: string, years: number): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  let a = Date.parse(`${start}T00:00:00Z`);
  const end = Date.parse(`${stop}T00:00:00Z`);
  while (a < end) {
    const d = new Date(a);
    const b = Math.min(end, Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate()));
    out.push([iso(a), iso(b)]);
    a = b;
  }
  return out;
}

export function hapiDataUrl(base: string, dataset: string, params: readonly string[], span: [string, string]): string {
  return `${base}/data?id=${dataset}&time.min=${span[0]}&time.max=${span[1]}&parameters=${params.join(",")}&format=csv`;
}

export function buildInsitu(
  c: InsituChoice,
  info: HapiInfo,
  csvChunks: readonly string[],
  meta: { retrieved: string; credit: string; source: string },
): InsituFile {
  const params = orderedParams(
    info,
    c.series.map((s) => s.param),
  );
  const fills = params.map((p) => Number(info.parameters.find((q) => q.name === p)!.fill ?? NaN));
  const fill = fills[0]!;
  if (fills.some((f) => f !== fill && !(Number.isNaN(f) && Number.isNaN(fill)))) {
    throw new Error(`${c.dataset}: parameters with different fill values`);
  }
  const rows = csvChunks.flatMap((text) => parseHapiCsv(text, params.length, fill));
  const startMs = Date.parse(`${c.start}T00:00:00Z`);
  const stepMs = c.bin_hours * 3_600_000;
  const n = Math.ceil((Date.parse(`${c.stop}T00:00:00Z`) - startMs) / stepMs);
  const series: InsituSeries[] = c.series.map((s) => ({
    key: s.param,
    label: s.label,
    units: s.units,
    log: s.log,
    values: binMeans(rows, startMs, c.bin_hours, n, params.indexOf(s.param)).map((v) =>
      v === null ? null : round3(v),
    ),
  }));
  return {
    craft: c.craft,
    dataset: c.dataset,
    ...meta,
    start: iso(startMs),
    stepS: c.bin_hours * 3600,
    windowDays: c.window_days,
    series,
    events: c.events,
  };
}
