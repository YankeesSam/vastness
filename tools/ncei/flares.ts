// T-263 (VN-EXT-034): NOAA NCEI's GOES XRS flare event lists as one shape. Two products cover 2010 to now:
//  - the yearly text reports (goes-xrs-report_YYYY.txt, GOES-14/15 era, to 2017-06-28): fixed columns, with the
//    flare's location on the disk where one was found and the NOAA region;
//  - the GOES-R XRS flare summaries (sci_xrsf-l2-flsum_gNN_*.nc, GOES-16 from 2017-02-09, GOES-18 from 2022-06-17):
//    one row per event status (start, peak, end, post-event) of each flare, class at the peak, no location.
// Pure: tools/donki/build.ts fetches the files.

import type { Column } from "./hdf5.ts";

export interface XrsFlare {
  /** Start, peak and end, UTC to the minute ("2024-05-08T04:37Z"). */
  begin: string;
  peak: string | null;
  end: string | null;
  /** GOES class as listed, "X1.0". */
  class: string;
  /** Location on the disk ("S22W10"), where the list gives one. */
  source: string | null;
  /** Which list: "GOES XRS report 2014", "GOES-16 XRS flare summary". */
  list: string;
}

const minuteIso = (ms: number): string => new Date(ms).toISOString().slice(0, 16) + "Z";

/** "C 32" -> "C3.2"; the report gives the magnitude as two digits with the point implied. */
function reportClass(letter: string, digits: string): string {
  const d = digits.trim();
  return `${letter}${d.slice(0, -1) || "0"}.${d.slice(-1)}`;
}

/**
 * The yearly text report. Columns (0-based): 0..4 data code "31777", 5..10 YYMMDD, 13..16 start hhmm, 18..21 end,
 * 23..26 maximum, 28..33 location, 59 class letter, 61..62 magnitude (two digits, point implied), 67..71 satellite.
 * End and maximum before the start fall on the next day.
 */
export function parseXrsReport(text: string, list: string): XrsFlare[] {
  const out: XrsFlare[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("31777") || line.length < 63) continue;
    const yy = Number(line.slice(5, 7));
    const day = Date.UTC(yy < 70 ? 2000 + yy : 1900 + yy, Number(line.slice(7, 9)) - 1, Number(line.slice(9, 11)));
    const hhmm = (s: string): number | null =>
      /^\d{4}$/.test(s) ? (Number(s.slice(0, 2)) * 60 + Number(s.slice(2))) * 60_000 : null;
    const start = hhmm(line.slice(13, 17));
    const letter = line[59]!;
    if (start === null || !/[ABCMX]/.test(letter) || !/^[\d ]\d$/.test(line.slice(61, 63))) continue;
    const later = (s: string): string | null => {
      const t = hhmm(s);
      return t === null ? null : minuteIso(day + t + (t < start ? 86_400_000 : 0));
    };
    const loc = line.slice(28, 34).trim();
    out.push({
      begin: minuteIso(day + start),
      peak: later(line.slice(23, 27)),
      end: later(line.slice(18, 22)),
      class: reportClass(letter, line.slice(61, 63)),
      source: /^[NS]\d{2}[EW]\d{2}$/.test(loc) ? loc : null,
      list,
    });
  }
  return out;
}

/** Seconds since 2000-01-01 12:00 UTC with leap seconds ignored, as the summaries' time variable says. */
const EPOCH_MS = Date.UTC(2000, 0, 1, 12);

/**
 * The GOES-R summary's columns (tools/ncei/hdf5.ts) to one flare per flare_id: begin from the EVENT_START row (the
 * ID's own YYYYMMDDHHMM where that row is outside the file), peak and class from EVENT_PEAK, end from EVENT_END.
 * Rows of overlapping flares interleave, so rows are grouped by ID, not by order. A flare with no peak row has no
 * class yet and is left out.
 */
export function flsumFlares(cols: Map<string, Column>, list: string): XrsFlare[] {
  const need = (k: string): Column => {
    const c = cols.get(k);
    if (!c) throw new Error(`${list}: no ${k} variable`);
    return c;
  };
  const time = need("time") as number[];
  const status = need("status") as string[];
  const id = need("flare_id") as number[];
  const cls = need("flare_class") as string[];
  const byId = new Map<number, { begin?: string; peak?: string; end?: string; class?: string }>();
  for (let i = 0; i < time.length; i++) {
    const s = status[i];
    if (s !== "EVENT_START" && s !== "EVENT_PEAK" && s !== "EVENT_END") continue;
    const f = byId.get(id[i]!) ?? {};
    byId.set(id[i]!, f);
    const iso = minuteIso(EPOCH_MS + time[i]! * 1000);
    if (s === "EVENT_START") f.begin = iso;
    else if (s === "EVENT_END") f.end = iso;
    else {
      f.peak = iso;
      if (/^[ABCMX]\d+(\.\d+)?$/.test(cls[i]!)) f.class = cls[i]!;
    }
  }
  const out: XrsFlare[] = [];
  for (const [k, f] of byId) {
    if (!f.class) continue;
    const d = String(k);
    const fromId = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${d.slice(8, 10)}:${d.slice(10, 12)}Z`;
    out.push({
      begin: f.begin ?? fromId,
      peak: f.peak ?? null,
      end: f.end ?? null,
      class: f.class,
      source: null,
      list,
    });
  }
  return out.sort((a, b) => a.begin.localeCompare(b.begin));
}
