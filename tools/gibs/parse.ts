// T-118 (VN-EXT-016): which daily Earth images to fetch from NASA GIBS, and the manifest that lists them. Pure; the
// fetch is tools/gibs/build.ts. Dates: the first day of every DONKI storm that reached Kp 8, and 1 April and
// 1 October of each year from 2010 (near the equinoxes, so both poles are mostly lit). Each image is the whole globe,
// equirectangular (EPSG:4326, 180 W at the left edge, north up), 2048x1024 JPEG, from the WMS "best" endpoint: VIIRS
// (Suomi NPP) corrected-reflectance true colour from its first day, MODIS Terra before it (with gaps between swaths).
// Where a day has no data (polar night, swath gaps) GIBS draws black; the app shows the base map there.
// T-233 (D-019): a VIIRS SNPP day that is mostly black (an outage: 2025-11-12 has data over only the western half) is
// fetched again from VIIRS NOAA-20, the same instrument on the next satellite, and the less black of the two is kept.
// "Mostly black" is measured on the decoded image, not guessed from its size.

import { createHash } from "node:crypto";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";
import { jpegSize } from "../textures/fetch.ts";

export const WIDTH = 2048;
export const HEIGHT = 1024;
export const VIIRS_LAYER = "VIIRS_SNPP_CorrectedReflectance_TrueColor";
export const MODIS_LAYER = "MODIS_Terra_CorrectedReflectance_TrueColor";
export const NOAA20_LAYER = "VIIRS_NOAA20_CorrectedReflectance_TrueColor";
/** NOAA-20 launched 2017-11-18; its VIIRS true colour is tried only from this day. */
export const NOAA20_FROM = "2018-01-01";
/** A pixel whose brightest channel is at most this is no data (GIBS draws no data as black). */
export const BLACK_LEVEL = 10;
/**
 * Above this black share a day falls back. Measured on the 49 days shipped in session 76 (512x256, brightest channel
 * at most 10): 0.06..0.20 from polar night and swath gaps, the most near the solstices; 2025-11-12 SNPP 0.66.
 */
export const MAX_BLACK_FRACTION = 0.3;
/** VIIRS SNPP corrected reflectance in GIBS starts here. */
export const VIIRS_FROM = "2015-11-24";
export const SERIES_FROM_YEAR = 2010;
export const SERIES_DAYS = ["04-01", "10-01"];
export const STORM_KP = 8;
/** A whole-globe day under this many bytes is mostly black: no data for the date. */
export const MIN_IMAGE_BYTES = 150_000;
/** One image loads at a time, only when Earth is drawn large. */
export const MAX_IMAGE_BYTES = 900_000;
export const MAX_TOTAL_BYTES = 32_000_000;
export const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";

/** The acknowledgement GIBS asks clients to show (nasa-gibs.github.io/gibs-api-docs). */
export const GIBS_CREDIT =
  "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS).";

export interface EarthImage {
  file: string;
  /** The UTC day, "2024-05-10". */
  date: string;
  layer: string;
  why: string;
  sha256: string;
  bytes: number;
}

export interface EarthManifest {
  source: string;
  credit: string;
  retrieved: string;
  width: number;
  height: number;
  projection: string;
  images: EarthImage[];
}

export interface Wanted {
  date: string;
  why: string;
}

const SERIES = "half-yearly series";

/** The storm days and the half-yearly series up to `end` (YYYY-MM-DD), sorted, one per day (a storm wins). */
export function selectDates(donki: Pick<DonkiFile, "storms">, end: string): Wanted[] {
  const byDay = new Map<string, Wanted>();
  for (let y = SERIES_FROM_YEAR; `${y}-01-01` <= end; y++)
    for (const md of SERIES_DAYS) {
      const date = `${y}-${md}`;
      if (date <= end) byDay.set(date, { date, why: SERIES });
    }
  for (const g of donki.storms) {
    const date = g.start.slice(0, 10);
    if (g.kpMax < STORM_KP || date > end || date < `${SERIES_FROM_YEAR}-01-01`) continue;
    const had = byDay.get(date);
    if (!had || had.why === SERIES) byDay.set(date, { date, why: `Kp ${g.kpMax} storm of ${date}` });
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function layerFor(date: string): string {
  return date >= VIIRS_FROM ? VIIRS_LAYER : MODIS_LAYER;
}

/** The layer to try when `layer` is mostly black on `date`, or null when there is none. */
export function fallbackLayer(date: string, layer: string): string | null {
  return layer === VIIRS_LAYER && date >= NOAA20_FROM ? NOAA20_LAYER : null;
}

/** The share of pixels that are no data, from the brightest channel of each pixel. */
export function blackFraction(brightest: Uint8Array): number {
  let n = 0;
  for (const v of brightest) if (v <= BLACK_LEVEL) n++;
  return brightest.length ? n / brightest.length : 1;
}

/** The brightest of R, G, B for each pixel of RGBA data. */
export function brightestChannel(rgba: Uint8Array | Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length >> 2);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = Math.max(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
  return out;
}

/**
 * The image to keep from those tried for one day, in order: the first whose black share is within the limit, else the
 * least black (ties to the earlier).
 */
export function chooseImage<T extends { black: number }>(tried: T[]): T {
  const ok = tried.find((t) => t.black <= MAX_BLACK_FRACTION);
  if (ok) return ok;
  return tried.reduce((a, b) => (b.black < a.black ? b : a));
}

export function wmsUrl(date: string, layer: string = layerFor(date)): string {
  const q = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    VERSION: "1.3.0",
    LAYERS: layer,
    STYLES: "",
    CRS: "EPSG:4326",
    BBOX: "-90,-180,90,180",
    WIDTH: String(WIDTH),
    HEIGHT: String(HEIGHT),
    FORMAT: "image/jpeg",
    TIME: date,
  });
  return `${WMS}?${q}`;
}

export function fileName(date: string): string {
  return `${date.replace(/-/g, "")}.jpg`;
}

/** Problems with one image's bytes against its entry; empty when it matches. */
export function verifyImage(e: EarthImage, b: Uint8Array): string[] {
  const out: string[] = [];
  const sha = createHash("sha256").update(b).digest("hex");
  if (sha !== e.sha256) out.push(`${e.file}: sha256 ${sha}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  if (b.length < MIN_IMAGE_BYTES) out.push(`${e.file}: ${b.length} bytes, a blank day (no data for ${e.date})`);
  const s = jpegSize(b);
  if (!s || s.width !== WIDTH || s.height !== HEIGHT)
    out.push(`${e.file}: ${s ? `${s.width}x${s.height}` : "not a JPEG"}, expected ${WIDTH}x${HEIGHT}`);
  return out;
}
