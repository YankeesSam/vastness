// T-123 (VN-EXT-021): the NASA Image and Video Library (images-api.nasa.gov) side of the mission images. Pure: the
// metadata from a `search?nasa_id=` answer, the JPEG to take from an `asset/` answer, the credit line, a rights check
// (items marked with someone else's copyright or a CC licence are refused: only NASA's own media ship), and the
// checks on a shrunk image. The fetch and resize are tools/nasaimages/build.ts.

import { createHash } from "node:crypto";
import { jpegSize } from "../textures/fetch.ts";

export const API = "https://images-api.nasa.gov";
/** The longest side of a shipped image (px). */
export const MAX_SIDE = 480;
export const QUALITY = 0.82;
export const MIN_IMAGE_BYTES = 5_000;
export const MAX_IMAGE_BYTES = 90_000;
export const MAX_TOTAL_BYTES = 8_000_000; // not a requirement: lazy images, outside VN-PRF-004 (raised for T-211)
export const LIBRARY_CREDIT = "Images from the NASA Image and Video Library (images.nasa.gov).";

export interface ImageMeta {
  nasaId: string;
  title: string;
  description: string;
  /** The creation date, "1977-09-05". */
  date: string;
  center: string | null;
  photographer: string | null;
  secondaryCreator: string | null;
}

export interface MissionImage {
  nasaId: string;
  title: string;
  credit: string;
  date: string;
  file: string;
  width: number;
  height: number;
  sha256: string;
  bytes: number;
  /** T-139 (VN-EXT-030): a rover raw image (`nasaId` is then its raw image ID), with its sol. */
  raw?: true;
  sol?: number;
}

export interface ImagesManifest {
  source: string;
  credit: string;
  retrieved: string;
  maxSide: number;
  /** Catalogue ID (as a string) to its images, in the order shown. */
  craft: Record<string, MissionImage[]>;
}

export function searchUrl(nasaId: string): string {
  return `${API}/search?nasa_id=${encodeURIComponent(nasaId)}`;
}

export function assetUrl(nasaId: string): string {
  return `${API}/asset/${encodeURIComponent(nasaId)}`;
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim() : null);

/** The one image item of a `search?nasa_id=` answer; throws unless exactly that ID comes back as an image. */
export function parseSearch(json: unknown, nasaId: string): ImageMeta {
  const items = (json as { collection?: { items?: unknown } })?.collection?.items;
  if (!Array.isArray(items)) throw new Error(`${nasaId}: not a search answer`);
  const hits = items
    .map((it: { data?: unknown }) => (Array.isArray(it?.data) ? (it.data[0] as Record<string, unknown>) : null))
    .filter((d) => d?.nasa_id === nasaId);
  if (hits.length !== 1) throw new Error(`${nasaId}: ${hits.length} items with this NASA ID`);
  const d = hits[0]!;
  if (d.media_type !== "image") throw new Error(`${nasaId}: media_type ${String(d.media_type)}, not image`);
  const date = str(d.date_created);
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) throw new Error(`${nasaId}: bad date_created ${String(date)}`);
  const title = str(d.title);
  if (!title) throw new Error(`${nasaId}: no title`);
  return {
    nasaId,
    title,
    description: str(d.description) ?? "",
    date: date.slice(0, 10),
    center: str(d.center),
    photographer: str(d.photographer),
    secondaryCreator: str(d.secondary_creator),
  };
}

const SIZES = ["medium", "large", "orig", "small"] as const;

/** The JPEG to shrink from an `asset/` answer: ~medium, else ~large, ~orig, ~small; https. Throws when none. */
export function pickAsset(json: unknown, nasaId: string): string {
  const items = (json as { collection?: { items?: unknown } })?.collection?.items;
  if (!Array.isArray(items)) throw new Error(`${nasaId}: not an asset answer`);
  const hrefs = items.map((x: { href?: unknown }) => (typeof x?.href === "string" ? x.href : ""));
  for (const s of SIZES) {
    const h = hrefs.find((u) => new RegExp(`~${s}\\.jpe?g$`, "i").test(u));
    if (h) return h.replace(/^http:\/\//, "https://");
  }
  throw new Error(`${nasaId}: no JPEG among ${hrefs.length} assets`);
}

/** Who to credit: the photographer, else the secondary creator, else NASA and its centre. */
export function creditFor(m: ImageMeta): string {
  if (m.photographer) return m.photographer;
  if (m.secondaryCreator) return m.secondaryCreator;
  return m.center ? `NASA/${m.center}` : "NASA";
}

const RIGHTS = /©|\bcopyright\b|all rights? reserved|\bCC[ -]BY\b|creative commons/i;

/** Why an item may not ship (someone else's rights are stated), or null for NASA media. */
export function rightsProblem(m: ImageMeta): string | null {
  for (const [k, v] of [
    ["credit", creditFor(m)],
    ["description", m.description],
  ] as const)
    if (RIGHTS.test(v)) return `${m.nasaId}: ${k} states other rights ("${v.match(RIGHTS)![0]}")`;
  return null;
}

/** The caption title: the override, else the library title, unless that is only the NASA ID. */
export function displayTitle(m: ImageMeta, override?: string): string {
  if (override) return override;
  if (m.title !== m.nasaId) return m.title;
  throw new Error(`${m.nasaId}: the library title is the NASA ID; give a title in tools/nasaimages/wanted.ts`);
}

/** The shrunk size: the longest side MAX_SIDE, never enlarged. */
export function fitSize(width: number, height: number): { width: number; height: number } {
  const k = Math.min(1, MAX_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

export function fileName(nasaId: string): string {
  return `${nasaId.replace(/[^A-Za-z0-9_-]/g, "_")}.jpg`;
}

/** Problems with one image's bytes against its entry; empty when it matches. */
export function verifyImage(e: MissionImage, b: Uint8Array): string[] {
  const out: string[] = [];
  const sha = createHash("sha256").update(b).digest("hex");
  if (sha !== e.sha256) out.push(`${e.file}: sha256 ${sha}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  if (b.length < MIN_IMAGE_BYTES || b.length > MAX_IMAGE_BYTES)
    out.push(`${e.file}: ${b.length} bytes, outside ${MIN_IMAGE_BYTES}..${MAX_IMAGE_BYTES}`);
  const s = jpegSize(b);
  if (!s || s.width !== e.width || s.height !== e.height)
    out.push(`${e.file}: ${s ? `${s.width}x${s.height}` : "not a JPEG"}, expected ${e.width}x${e.height}`);
  else if (Math.max(s.width, s.height) > MAX_SIDE) out.push(`${e.file}: ${s.width}x${s.height}, over ${MAX_SIDE}`);
  return out;
}
