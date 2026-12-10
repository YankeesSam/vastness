import srsData from "../../../data/srs.json";
import { dayAt, indexDays, reportAt, type SrsIndex } from "../../core/spaceweather/srs";
import type { SrsDay, SrsYearFile } from "../../core/spaceweather/types";
import { utcFromTdb } from "../../core/time/scales";
import { loadAsset } from "./loader";

// T-162 (VN-EXT-033): NOAA SWPC's solar region summaries and daily sunspot numbers, one file a year
// (public/spaceweather/srs), fetched from our own origin only for the years the time shown needs, while the space
// weather layer is on. Frame-loop code reads the cache; a miss asks for the year and answers null meanwhile.

const YEARS = new Set<number>(srsData.years);
const years = new Map<number, SrsIndex | "loading" | "failed">();
const listeners = new Set<() => void>();

export const SRS_CREDIT = srsData.credit;
export const SRS_SPAN = { from: srsData.years[0] ?? null, to: srsData.years.at(-1) ?? null };

/** Called when a year finishes loading (the panel re-renders). */
export function onSrsLoaded(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

function year(y: number): SrsIndex | null {
  if (!YEARS.has(y)) return null;
  const had = years.get(y);
  if (had === undefined) {
    years.set(y, "loading");
    loadAsset(`spaceweather/srs/${y}.json`)
      .then((buf) => {
        const f = JSON.parse(new TextDecoder().decode(buf)) as SrsYearFile;
        years.set(y, indexDays(f.days));
        listeners.forEach((l) => l());
      })
      .catch((e: unknown) => {
        console.error("solar region summaries:", e);
        years.set(y, "failed");
      });
    return null;
  }
  return typeof had === "string" ? null : had;
}

const DAY = 86400;
const yearOf = (t: number) => utcFromTdb(t).year;

/** The region report to draw at TDB t (within a day of its valid time), from whichever year holds it, or null. */
export function srsReportAt(t: number): { day: SrsDay; t: number } | null {
  let best: { day: SrsDay; t: number } | null = null;
  for (const y of new Set([yearOf(t - DAY), yearOf(t), yearOf(t + DAY)])) {
    const ix = year(y);
    const r = ix && reportAt(ix, t);
    if (r && (!best || Math.abs(r.t - t) < Math.abs(best.t - t))) best = r;
  }
  return best;
}

/** The day (with its sunspot number) containing TDB t, or null while loading or outside the build. */
export function srsDayAt(t: number): SrsDay | null {
  const ix = year(yearOf(t));
  return ix && dayAt(ix, t);
}

let record: Promise<SrsDay[]> | null = null;

/** T-230 (VN-INF-019): every shipped day, for the solar cycle chart; fetched only when it is asked for. */
export function loadSrsRecord(): Promise<SrsDay[]> {
  record ??= Promise.all(
    srsData.years.map((y) =>
      loadAsset(`spaceweather/srs/${y}.json`).then(
        (buf) => (JSON.parse(new TextDecoder().decode(buf)) as SrsYearFile).days,
      ),
    ),
  ).then((years) => years.flat());
  record.catch(() => {
    record = null; // a later request tries again
  });
  return record;
}
