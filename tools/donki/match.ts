// T-263 (VN-EXT-034): GOES classes for DONKI's flares from NOAA NCEI's GOES XRS event lists (tools/ncei/flares.ts).
// DONKI names a flare by its GOES start minute, so a flare is matched by time first, then by place where both
// sides give one. The place DONKI gives here is its CME's source (the flare list itself is not served, D-006), which
// can differ from the flare's own by tens of degrees, so an event that starts in the very same minute is taken
// wherever it was; place decides only between starts a few minutes apart. Pure.

import type { Flare } from "../../src/core/spaceweather/types.ts";
import { parseSourceLocation } from "../../src/core/spaceweather/types.ts";
import type { XrsFlare } from "../ncei/flares.ts";

/** Start times further apart than this are different flares. */
export const MATCH_MINUTES = 10;
/** Where both give a location, they must agree this closely in latitude and in longitude (degrees). */
export const MATCH_DEGREES = 15;
export const FLARE_RULE = `a DONKI flare takes the class of the NCEI GOES XRS event that starts in the same minute, or within ${MATCH_MINUTES} minutes at a place within ${MATCH_DEGREES} degrees in latitude and longitude where both give one; the nearest start wins, then the earlier list (the yearly reports, then GOES-16, then GOES-18)`;

export interface FlareMatch {
  flares: Flare[];
  matched: number;
}

/** `lists` in order of preference; each sorted by begin. */
export function matchFlareClasses(flares: Flare[], lists: XrsFlare[][]): FlareMatch {
  const minute = (iso: string): number => Date.parse(iso) / 60_000;
  const indexed = lists.map((l) => l.map((e) => ({ e, t: minute(e.begin) })));
  let matched = 0;
  const out = flares.map((f) => {
    const t = minute(f.begin);
    const here = parseSourceLocation(f.source);
    let best: { e: XrsFlare; dt: number } | null = null;
    for (const list of indexed) {
      // binary search for the first event at or after t - MATCH_MINUTES
      let lo = 0;
      let hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid]!.t < t - MATCH_MINUTES) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < list.length && list[i]!.t <= t + MATCH_MINUTES; i++) {
        const { e, t: te } = list[i]!;
        const there = parseSourceLocation(e.source);
        if (
          te !== t &&
          here &&
          there &&
          (Math.abs(here.lat - there.lat) > MATCH_DEGREES || Math.abs(here.lon - there.lon) > MATCH_DEGREES)
        )
          continue;
        const dt = Math.abs(te - t);
        if (!best || dt < best.dt) best = { e, dt };
      }
    }
    if (!best) return f;
    matched++;
    return { ...f, class: best.e.class };
  });
  return { flares: out, matched };
}
