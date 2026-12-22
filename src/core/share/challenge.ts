import { PLANET_COVERAGE } from "../time/clock";
import { formatUtc, parseUtc, SECONDS_PER_DAY } from "../time/scales";
import { fragmentFields, FRAGMENT_VERSION } from "./fragment";

// VN-WEB-008 (T-274): a question and its answer test in the link's fragment, checked in the browser against the view:
//
//   v=1&q=Find%20the%20day%20...&a=2012-08-25,30&o=-31
//
//   q  the question, plain text
//   a  the answer's UTC day and how many days either side still count
//   o  the object that must be selected (Horizons ID)
//
// a, o or both. A link may carry the view's fields too (fragment.ts). One that fails a check poses no question: half
// an answer test would pass wrong answers. The answer can be read in the link by anyone who looks.

/** Longest question, characters. */
export const MAX_QUESTION = 200;
/** Widest tolerance, days (100 years). */
export const MAX_DAYS = 36525;

export interface Challenge {
  question: string;
  /** The answer's UTC day, YYYY-MM-DD, with `days`. */
  date?: string;
  /** Whole days either side of `date` that still count. */
  days?: number;
  /** The object to select, Horizons ID. */
  object?: number;
}

export interface ChallengeResult {
  ok: boolean;
  /** Whether the time shown passes; absent when the time is not asked. */
  date?: boolean;
  /** Whether the selected object passes; absent when no object is asked. */
  object?: boolean;
}

/** One line of plain text: no control, direction-override or broken characters, at most MAX_QUESTION long. */
export function cleanQuestion(s: string): string {
  const line = s.replace(/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]+/gu, " ").replace(/ {2,}/g, " ");
  return Array.from(line.trim()).slice(0, MAX_QUESTION).join("").trim();
}

/** The fragment fields q, a and o, without the version. */
export function encodeChallenge(c: Challenge): string {
  // chat apps end a link at some characters encodeURIComponent leaves alone
  const q = encodeURIComponent(cleanQuestion(c.question)).replace(
    /[!'()*]/g,
    (x) => `%${x.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  const parts = [`q=${q}`];
  if (c.date !== undefined) parts.push(`a=${c.date},${c.days ?? 0}`);
  if (c.object !== undefined) parts.push(`o=${c.object}`);
  return parts.join("&");
}

/** The challenge a fragment carries, or null. `known` says whether an object ID exists. */
export function decodeChallenge(fragment: string, known: (id: number) => boolean): Challenge | null {
  const f = fragmentFields(fragment);
  if (!f || f.get("v") !== String(FRAGMENT_VERSION)) return null;
  const question = cleanQuestion(f.get("q") ?? "");
  const a = f.get("a");
  const o = f.get("o");
  if (question === "" || (a === undefined && o === undefined)) return null;
  const out: Challenge = { question };
  if (a !== undefined) {
    const m = /^(\d{4}-\d{2}-\d{2}),(\d{1,5})$/.exec(a);
    if (!m || Number(m[2]) > MAX_DAYS) return null;
    try {
      const t = parseUtc(m[1]!);
      if (t < PLANET_COVERAGE.start || t > PLANET_COVERAGE.end) return null;
    } catch {
      return null;
    }
    out.date = m[1]!;
    out.days = Number(m[2]);
  }
  if (o !== undefined) {
    if (!/^-?\d{1,10}$/.test(o) || !known(Number(o))) return null;
    out.object = Number(o);
  }
  return out;
}

/** The UTC day of a TDB instant, YYYY-MM-DD. */
export const utcDay = (t: number): string => formatUtc(t, 0).slice(0, 10);

/** Whole UTC days from day a to day b. */
const daysBetween = (a: string, b: string): number => Math.round((parseUtc(b) - parseUtc(a)) / SECONDS_PER_DAY);

/** Tests the view (its time and selection) against the answer. */
export function checkChallenge(c: Challenge, view: { t: number; selection: number | null }): ChallengeResult {
  const out: ChallengeResult = { ok: true };
  if (c.date !== undefined) out.date = Math.abs(daysBetween(c.date, utcDay(view.t))) <= (c.days ?? 0);
  if (c.object !== undefined) out.object = view.selection === c.object;
  out.ok = out.date !== false && out.object !== false;
  return out;
}
