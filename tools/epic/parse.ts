// T-119 (VN-EXT-017): which full-disc Earth images to take from NASA EPIC (DSCOVR at L1, natural colour), and the
// manifest that lists them. Pure; the fetch and resize are tools/epic/build.ts. Dates: the 1st of every month from
// EPIC's first month, and the first day of every DONKI storm that reached Kp 8; each moved to the nearest day EPIC has
// images for, within MAX_SHIFT_DAYS. From each day the image taken nearest 12:00 UTC (EPIC images every 1 to 2 hours).
// The archive's 2048x2048 JPEG is shrunk to SIZE x SIZE for the info panel.

import { createHash } from "node:crypto";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";
import { jpegSize } from "../textures/fetch.ts";

export const API = "https://epic.gsfc.nasa.gov/api/natural";
export const ARCHIVE = "https://epic.gsfc.nasa.gov/archive/natural";
/** The panel image, square. */
export const SIZE = 512;
export const QUALITY = 0.85;
export const STORM_KP = 8;
/** A wanted day with no EPIC images moves to the nearest day that has some, at most this far. */
export const MAX_SHIFT_DAYS = 5;
export const MIN_IMAGE_BYTES = 10_000;
export const MAX_IMAGE_BYTES = 120_000;
export const MAX_TOTAL_BYTES = 12_000_000;
/** What the EPIC site asks (epic.gsfc.nasa.gov/about, read 2026-12-02). */
export const EPIC_CREDIT =
  "Earth images from NASA's EPIC camera on NOAA's DSCOVR spacecraft, courtesy of the NASA EPIC Team.";

export interface EpicShot {
  /** EPIC's image name, "epic_1b_20240510002712". */
  image: string;
  /** Capture time, UTC ISO with Z, "2024-05-10T00:22:24Z". */
  time: string;
  /** The sub-spacecraft point near the disc centre (degrees). */
  lat: number;
  lon: number;
}

export interface EpicImage extends EpicShot {
  file: string;
  why: string;
  sha256: string;
  bytes: number;
}

export interface EpicManifest {
  source: string;
  credit: string;
  retrieved: string;
  size: number;
  images: EpicImage[];
}

export interface Wanted {
  /** The EPIC day, "2024-05-10". */
  date: string;
  why: string;
}

const DAY_MS = 86_400_000;
const dayMs = (d: string): number => Date.parse(`${d}T00:00:00Z`);

/** The days of the API's `all` list ([{date}]), sorted. */
export function parseAvailable(json: unknown): string[] {
  if (!Array.isArray(json)) throw new Error("EPIC available dates: not a list");
  const out = json.map((x: { date?: unknown }) => {
    if (typeof x?.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(x.date))
      throw new Error(`EPIC available dates: bad entry ${JSON.stringify(x)}`);
    return x.date;
  });
  return [...new Set(out)].sort();
}

/** One day's image list (api/natural/date/YYYY-MM-DD), sorted by time. EPIC's dates are UTC. */
export function parseDay(json: unknown): EpicShot[] {
  if (!Array.isArray(json)) throw new Error("EPIC day: not a list");
  return json
    .map((x: { image?: unknown; date?: unknown; centroid_coordinates?: { lat?: unknown; lon?: unknown } }) => {
      const c = x?.centroid_coordinates;
      if (
        typeof x?.image !== "string" ||
        !/^epic_1b_\d{14}$/.test(x.image) ||
        typeof x.date !== "string" ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(x.date) ||
        typeof c?.lat !== "number" ||
        typeof c.lon !== "number"
      )
        throw new Error(`EPIC day: bad entry ${JSON.stringify(x).slice(0, 200)}`);
      return { image: x.image, time: `${x.date.replace(" ", "T")}Z`, lat: c.lat, lon: c.lon };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** The day's shot taken nearest 12:00 UTC (the earlier on a tie), or null for an empty day. */
export function pickShot(shots: readonly EpicShot[]): EpicShot | null {
  let best: EpicShot | null = null;
  let bestD = Infinity;
  for (const s of shots) {
    const ms = Date.parse(s.time);
    const d = Math.abs(ms - (dayMs(s.time.slice(0, 10)) + DAY_MS / 2));
    if (d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

/** The available days within MAX_SHIFT_DAYS of `date`, nearest first (the earlier on a tie). */
export function nearbyAvailable(available: readonly string[], date: string): string[] {
  const t = dayMs(date);
  return available
    .map((d) => ({ d, dd: Math.abs(dayMs(d) - t) }))
    .filter((x) => x.dd <= MAX_SHIFT_DAYS * DAY_MS)
    .sort((a, b) => a.dd - b.dd || a.d.localeCompare(b.d))
    .map((x) => x.d);
}

/** The nearest available day to `date` within MAX_SHIFT_DAYS (the earlier on a tie), or null. */
export function nearestAvailable(available: readonly string[], date: string): string | null {
  return nearbyAvailable(available, date)[0] ?? null;
}

const MONTHLY = "monthly series";

/** The monthly series and the storm days up to `end`, moved onto available days, sorted, one per day (a storm wins). */
export function selectDates(donki: Pick<DonkiFile, "storms">, available: readonly string[], end: string): Wanted[] {
  const byDay = new Map<string, Wanted>();
  const first = available[0];
  if (!first) return [];
  const put = (date: string, why: string, storm: boolean) => {
    if (date > end || date < first) return;
    const d = nearestAvailable(available, date);
    if (!d || d > end) return;
    const had = byDay.get(d);
    if (!had || (storm && had.why === MONTHLY)) byDay.set(d, { date: d, why });
  };
  for (let y = Number(first.slice(0, 4)), m = Number(first.slice(5, 7)); ; m === 12 ? (y++, (m = 1)) : m++) {
    const date = `${y}-${String(m).padStart(2, "0")}-01`;
    if (date > end) break;
    // EPIC's first month starts mid-month: take its first day instead of a 1st before it
    put(date < first ? first : date, MONTHLY, false);
  }
  for (const g of donki.storms) {
    if (g.kpMax < STORM_KP) continue;
    const date = g.start.slice(0, 10);
    put(date, `Kp ${g.kpMax} storm of ${date}`, true);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function dayUrl(date: string): string {
  return `${API}/date/${date}`;
}

export function allUrl(): string {
  return `${API}/all`;
}

/** The archive's 2048x2048 JPEG of a shot. */
export function imageUrl(s: EpicShot): string {
  const [y, m, d] = s.time.slice(0, 10).split("-");
  return `${ARCHIVE}/${y}/${m}/${d}/jpg/${s.image}.jpg`;
}

export function fileName(s: EpicShot): string {
  return `${s.image.slice(8)}.jpg`;
}

/** Problems with one image's bytes against its entry; empty when it matches. */
export function verifyImage(e: EpicImage, b: Uint8Array): string[] {
  const out: string[] = [];
  const sha = createHash("sha256").update(b).digest("hex");
  if (sha !== e.sha256) out.push(`${e.file}: sha256 ${sha}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  if (b.length < MIN_IMAGE_BYTES || b.length > MAX_IMAGE_BYTES)
    out.push(`${e.file}: ${b.length} bytes, outside ${MIN_IMAGE_BYTES}..${MAX_IMAGE_BYTES}`);
  const s = jpegSize(b);
  if (!s || s.width !== SIZE || s.height !== SIZE)
    out.push(`${e.file}: ${s ? `${s.width}x${s.height}` : "not a JPEG"}, expected ${SIZE}x${SIZE}`);
  return out;
}
