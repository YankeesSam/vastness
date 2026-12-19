// T-104 (VN-EXT-009): which Sun images to fetch from Helioviewer, and the manifest that lists them. Pure; the fetch
// is tools/helioviewer/build.ts. Dates: the eruption (first linked CME) of every DONKI storm that reached Kp 8, and a
// sparse regular series, the first day of each quarter from SDO's first science months on. Each image is the
// SDO/AIA 171 Angstrom view nearest the date, as Helioviewer renders it (solar north up), 256 px square.

import { createHash } from "node:crypto";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";

export const SIZE_PX = 256;
/** arcsec per pixel: the disk (about 960 arcsec in radius) fills about 0.78 of the half-width. */
export const IMAGE_SCALE = 9.6;
export const LAYER = "[SDO,AIA,AIA,171,1,100]";
/** Helioviewer's source ID for SDO AIA 171 (getClosestImage). */
export const SOURCE_ID = 10;

// T-145 (VN-EXT-033): the same dates in visible light, SDO/HMI continuum (intensitygram): the photosphere with its
// sunspots. The dates start in 2010-07, after HMI's first science data (2010-05), so SOHO/MDI is never needed.
export type SunView = "euv" | "visible";
/** T-264 (VN-EXT-035): the two STEREO EUVI 171 imagers, for the far side of 2011-2014. */
export type StereoSource = "stereoA" | "stereoB";
export type SunSource = SunView | StereoSource;
export const VIEWS: Record<SunSource, { layer: string; sourceId: number; prefix: string }> = {
  euv: { layer: LAYER, sourceId: SOURCE_ID, prefix: "" },
  visible: { layer: "[SDO,HMI,HMI,continuum,1,100]", sourceId: 18, prefix: "hmi-" },
  stereoA: { layer: "[STEREO_A,SECCHI,EUVI,171,1,100]", sourceId: 20, prefix: "euvia-" },
  stereoB: { layer: "[STEREO_B,SECCHI,EUVI,171,1,100]", sourceId: 24, prefix: "euvib-" },
};
export const SERIES_FROM = "2010-07-01";
export const STORM_KP = 8;
/**
 * Size guards, per image and for all of them. Not a requirement: users load one image at a time, only when the Sun
 * is drawn large, so the initial download (VN-PRF-004) is untouched; the total only keeps the repository and the
 * Pages site (about 1 GB each) in check. Raised from 9 MB to 24 MB in session 51 (user) for both views and more dates.
 */
export const MAX_IMAGE_BYTES = 120_000;
export const MAX_TOTAL_BYTES = 24_000_000;

/**
 * T-203 (VN-EXT-009, D-033): half the Sun's mean synodic rotation (27.2753 days, Carrington): an image taken this long
 * after (or before) another shows, from Earth, the hemisphere that was then on the far side.
 */
export const HALF_SYNODIC_DAYS = 27.2753 / 2;

/** The far-side companion's candidate dates for an image asked for at `date`: half a rotation later (when not past
 * `end`), then half a rotation earlier. */
export function backDates(date: string, end: string): string[] {
  const t = Date.parse(`${date.slice(0, 16)}:00Z`);
  const h = HALF_SYNODIC_DAYS * 86_400_000;
  const minute = (ms: number) => `${new Date(Math.round(ms / 60_000) * 60_000).toISOString().slice(0, 16)}Z`;
  const later = t + h;
  return Date.parse(`${end}T23:59:59Z`) >= later ? [minute(later), minute(t - h)] : [minute(t - h)];
}

/**
 * Helioviewer serves the frame nearest the date asked for, which in an archive gap can be days away: a companion
 * further than this from its date would not show the far side of the time, and is not used.
 */
export const MAX_BACK_OFFSET_DAYS = 1;

/** Whether a frame at `imageDate` (ISO) is close enough to the date asked for (`requested`, "...T15:18Z"). */
export function backUsable(requested: string, imageDate: string): boolean {
  const d = Math.abs(Date.parse(imageDate) - Date.parse(`${requested.slice(0, 16)}:00Z`));
  return d <= MAX_BACK_OFFSET_DAYS * 86_400_000;
}

/**
 * T-264 (VN-EXT-035): an image is kept only when Helioviewer's nearest frame is within this many days of the date
 * asked for. In an archive gap the nearest frame can be months away (HMI's for 2010-07-01 and 2010-10-01 are both of
 * 2010-12-06): filed under its date it would show another time's Sun, and twice. Such a date has no image in that
 * view; in visible light the region summary is drawn instead (T-162).
 */
export const MAX_FRONT_OFFSET_DAYS = 2;

export function frontUsable(requested: string, imageDate: string): boolean {
  const d = Math.abs(Date.parse(imageDate) - Date.parse(`${requested.slice(0, 16)}:00Z`));
  return d <= MAX_FRONT_OFFSET_DAYS * 86_400_000;
}

/**
 * T-264 (VN-EXT-035): from 2011 (STEREO-A and B more than 85 degrees either side of Earth) to STEREO-B's last frame
 * in Helioviewer (contact was lost on 2014-10-01), the far side of an EUV image is STEREO-A's and STEREO-B's EUVI
 * 171 Angstrom views of the same moment instead of a companion half a rotation away.
 */
export const STEREO_FROM = "2011-01-01";
export const STEREO_TO = "2014-09-27";
/** A STEREO frame further than this from the SDO frame is not of the same moment and is not used. */
export const MAX_STEREO_OFFSET_HOURS = 2;

/** Whether an image of `view` taken at `imageDate` (ISO) has its far side from STEREO. */
export function wantsStereo(view: SunView, imageDate: string): boolean {
  const day = imageDate.slice(0, 10);
  return view === "euv" && day >= STEREO_FROM && day <= STEREO_TO;
}

export function stereoUsable(frontDate: string, imageDate: string): boolean {
  return Math.abs(Date.parse(imageDate) - Date.parse(frontDate)) <= MAX_STEREO_OFFSET_HOURS * 3_600_000;
}

export function jp2HeaderUrl(id: string): string {
  return `https://api.helioviewer.org/v2/getJP2Header/?id=${id}`;
}

/**
 * The observer's Stonyhurst heliographic longitude and latitude (degrees; Earth at longitude 0, west positive, so
 * STEREO-A, ahead of Earth, is positive) from a getJP2Header answer (the image's FITS keywords as XML elements).
 */
export function readObserver(xml: string): { lon: number; lat: number } {
  const num = (k: string): number => {
    const m = new RegExp(`<${k}>\\s*([-+0-9.eE]+)\\s*</${k}>`).exec(xml);
    if (!m) throw new Error(`no ${k} in Helioviewer JP2 header: ${xml.slice(0, 200)}`);
    return Number(m[1]);
  };
  return { lon: num("HGLN_OBS"), lat: num("HGLT_OBS") };
}

export interface StereoImage extends Omit<SunImage, "why" | "back" | "stereo"> {
  craft: "A" | "B";
  /** Stonyhurst longitude and latitude of the spacecraft at the frame (degrees), from the image's own header. */
  observerLon: number;
  observerLat: number;
}

export interface SunImage {
  file: string;
  /** The date asked for, "2024-05-08T05:36Z". */
  requested: string;
  /** The image's own time (Helioviewer's nearest AIA frame), UTC ISO to the second. */
  imageDate: string;
  why: string;
  /** Solar radius as a fraction of the image half-width (to fit the image to the drawn Sun). */
  diskFraction: number;
  sha256: string;
  bytes: number;
  /**
   * T-203: the far-side companion, taken about half a synodic rotation from this one (no `why` of its own); absent
   * when Helioviewer has no frame within MAX_BACK_OFFSET_DAYS of either candidate date.
   */
  back?: Omit<SunImage, "why" | "back" | "stereo">;
  /** T-264: STEREO-A and STEREO-B (in that order) of the same moment, in place of `back` for EUV 2011-2014. */
  stereo?: StereoImage[];
}

export interface SunManifest {
  source: string;
  credit: string;
  retrieved: string;
  layer: string;
  sizePx: number;
  imageScale: number;
  images: SunImage[];
  /** T-145: HMI continuum images for the same dates (requested matches images[i].requested). */
  visibleLayer?: string;
  visible?: SunImage[];
  /** T-203: the last day a far-side companion may be taken (DONKI's span end at the build). */
  archiveEnd?: string;
}

export interface Wanted {
  date: string;
  why: string;
}

/** The storm eruptions and the quarterly series up to `end` (YYYY-MM-DD), sorted, without two on the same day. */
export function selectDates(donki: Pick<DonkiFile, "storms" | "cmes">, end: string): Wanted[] {
  const starts = new Map(donki.cmes.map((c) => [c.id, c.start]));
  const out: Wanted[] = [];
  for (const g of donki.storms) {
    if (g.kpMax < STORM_KP) continue;
    const eruption = g.cmes
      .map((id) => starts.get(id) ?? `${id.slice(0, 16)}Z`)
      .sort()
      .at(-1);
    out.push({ date: eruption ?? g.start, why: `eruption before the Kp ${g.kpMax} storm of ${g.start.slice(0, 10)}` });
  }
  for (let y = Number(SERIES_FROM.slice(0, 4)); ; y++) {
    let done = false;
    for (const m of ["01", "04", "07", "10"]) {
      const d = `${y}-${m}-01`;
      if (d < SERIES_FROM) continue;
      if (d > end) {
        done = true;
        break;
      }
      out.push({ date: `${d}T00:00Z`, why: "quarterly series" });
    }
    if (done) break;
  }
  out.sort((a, b) => a.date.localeCompare(b.date));
  // storms first when both fall on one day
  const byDay = new Map<string, Wanted>();
  for (const w of out) {
    const k = w.date.slice(0, 10);
    const had = byDay.get(k);
    if (!had || (had.why === "quarterly series" && w.why !== "quarterly series")) byDay.set(k, w);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function fileName(date: string, view: SunSource = "euv"): string {
  return `${VIEWS[view].prefix}${date.slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}.png`;
}

export function screenshotUrl(date: string, view: SunSource = "euv"): string {
  const q = new URLSearchParams({
    date: `${date.slice(0, 16)}:00Z`,
    imageScale: String(IMAGE_SCALE),
    layers: VIEWS[view].layer,
    x0: "0",
    y0: "0",
    width: String(SIZE_PX),
    height: String(SIZE_PX),
    display: "true",
    watermark: "false",
  });
  return `https://api.helioviewer.org/v2/takeScreenshot/?${q}`;
}

export function closestUrl(date: string, view: SunSource = "euv"): string {
  return `https://api.helioviewer.org/v2/getClosestImage/?date=${date.slice(0, 16)}:00Z&sourceId=${VIEWS[view].sourceId}`;
}

/** The image date and disk fraction from a getClosestImage answer. */
export function readClosest(body: string): { id: string; imageDate: string; diskFraction: number } {
  const j = JSON.parse(body) as { id?: string; date?: string; rsun?: number; scale?: number };
  if (!j.date || !j.rsun || !j.scale) throw new Error(`no image in Helioviewer answer: ${body.slice(0, 200)}`);
  // scale is Helioviewer's, after it rescales STEREO frames to their size at 1 au (scaleCorrection), as it renders them
  const rsunArcsec = j.rsun * j.scale;
  return {
    id: String(j.id ?? ""),
    imageDate: `${j.date.replace(" ", "T")}Z`,
    diskFraction: Number((rsunArcsec / IMAGE_SCALE / (SIZE_PX / 2)).toFixed(4)),
  };
}

/** The width and height in a PNG's IHDR chunk, or null. */
export function pngSize(b: Uint8Array): { width: number; height: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v)) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { width: dv.getUint32(16), height: dv.getUint32(20) };
}

/** Problems with one image's bytes against its entry; empty when it matches. */
export function verifyImage(e: Pick<SunImage, "file" | "sha256" | "bytes">, b: Uint8Array): string[] {
  const out: string[] = [];
  const sha = createHash("sha256").update(b).digest("hex");
  if (sha !== e.sha256) out.push(`${e.file}: sha256 ${sha}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  const s = pngSize(b);
  if (!s || s.width !== SIZE_PX || s.height !== SIZE_PX)
    out.push(`${e.file}: ${s ? `${s.width}x${s.height}` : "not a PNG"}, expected ${SIZE_PX}x${SIZE_PX}`);
  return out;
}
