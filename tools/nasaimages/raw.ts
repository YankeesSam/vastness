// T-139 (VN-EXT-030): recent raw images from the operating Mars rovers' public raw-image feeds on mars.nasa.gov,
// picked at build time and shown in their landing sites' panels with sol and date. Pure: the feed URLs, the items read
// from a feed answer, the credit line, and the pick. The fetch and resize are tools/nasaimages/build.ts.
//
// Terms: JPL's image use policy (https://www.jpl.nasa.gov/jpl-image-use-policy) lets JPL images be used for any
// purpose with credit; the raw-image pages credit "NASA/JPL-Caltech", with "/MSSS" for the Malin Space Science Systems
// cameras on Curiosity (Mastcam, MAHLI, MARDI) and "/ASU" for Perseverance's Mastcam-Z (the feed's own credit field).

export type Rover = "msl" | "mars2020";

/** Landing site ID (data/landings.json) to its rover's feed. */
export const RAW_ROVERS: Record<number, Rover> = { 8000044: "msl", 8000046: "mars2020" };

/** How many raw images each rover's panel shows, and how many feed items are read to choose them. */
export const RAW_PER_ROVER = 3;
export const RAW_FEED_ITEMS = 100;

export function rawFeedUrl(rover: Rover): string {
  return rover === "msl"
    ? `https://mars.nasa.gov/api/v1/raw_image_items/?order=sol%20desc,instrument_sort%20asc,sample_type_sort%20asc,%20date_taken%20desc&per_page=${RAW_FEED_ITEMS}&page=0&condition_1=msl:mission`
    : `https://mars.nasa.gov/rss/api/?feed=raw_images&category=mars2020&feedtype=json&num=${RAW_FEED_ITEMS}&page=0&order=sol+desc&search=`;
}

export interface RawItem {
  imageId: string;
  sol: number;
  /** UTC date taken, "2026-12-04". */
  date: string;
  instrument: string;
  credit: string;
  /** The JPEG to shrink (https). */
  url: string;
  /** False for thumbnails and subframes. */
  full: boolean;
}

/** Cameras worth showing (wide views of the ground), in order of preference. */
export const PREFERRED: Record<Rover, readonly string[]> = {
  msl: ["MAST_LEFT", "MAST_RIGHT", "NAV_LEFT_B", "NAV_RIGHT_B", "FHAZ_LEFT_B", "RHAZ_LEFT_B"],
  mars2020: [
    "MCZ_LEFT",
    "MCZ_RIGHT",
    "NAVCAM_LEFT",
    "NAVCAM_RIGHT",
    "FRONT_HAZCAM_LEFT_A",
    "FRONT_HAZCAM_RIGHT_A",
    "REAR_HAZCAM_LEFT",
  ],
};

const MSSS = new Set(["MAST_LEFT", "MAST_RIGHT", "MAHLI", "MARDI"]);
const https = (u: string): string => u.replace(/^http:\/\//, "https://");

/** The items of a feed answer, in feed order (newest sol first). Throws on an answer that is not a feed. */
export function parseRawFeed(rover: Rover, json: unknown): RawItem[] {
  if (rover === "msl") {
    const items = (json as { items?: unknown })?.items;
    if (!Array.isArray(items)) throw new Error("msl raw feed: no items");
    return items.map((it: Record<string, unknown>) => {
      const ext = (it.extended ?? {}) as Record<string, unknown>;
      const instrument = String(it.instrument);
      return {
        imageId: String(it.imageid),
        sol: Number(it.sol),
        date: String(it.date_taken).slice(0, 10),
        instrument,
        credit: MSSS.has(instrument) ? "NASA/JPL-Caltech/MSSS" : "NASA/JPL-Caltech",
        url: https(String(it.url)),
        full: ext.sample_type === "full" && it.is_thumbnail !== true,
      };
    });
  }
  const images = (json as { images?: unknown })?.images;
  if (!Array.isArray(images)) throw new Error("mars2020 raw feed: no images");
  return images.map((it: Record<string, unknown>) => {
    const files = (it.image_files ?? {}) as Record<string, string>;
    const cam = (it.camera ?? {}) as Record<string, unknown>;
    return {
      imageId: String(it.imageid),
      sol: Number(it.sol),
      date: String(it.date_taken_utc).slice(0, 10),
      instrument: String(cam.instrument),
      credit: typeof it.credit === "string" && it.credit.trim() ? it.credit.trim() : "NASA/JPL-Caltech",
      url: https(files.large ?? files.medium ?? ""),
      full: it.sample_type === "Full",
    };
  });
}

/**
 * Up to n full-frame JPEGs from the preferred cameras: the newest sol first, one per camera in order of preference,
 * then more from the same cameras if there are fewer cameras than n. Deterministic for a given feed answer.
 */
export function pickRaw(rover: Rover, items: readonly RawItem[], n = RAW_PER_ROVER): RawItem[] {
  const ok = items.filter((i) => i.full && /\.jpe?g$/i.test(i.url) && PREFERRED[rover].includes(i.instrument));
  if (!ok.length) return [];
  const rank = (i: RawItem) => PREFERRED[rover].indexOf(i.instrument);
  const sorted = [...ok].sort((a, b) => b.sol - a.sol || rank(a) - rank(b) || a.imageId.localeCompare(b.imageId));
  const out: RawItem[] = [];
  const seen = new Set<string>();
  for (const i of sorted)
    if (out.length < n && !seen.has(i.instrument)) {
      seen.add(i.instrument);
      out.push(i);
    }
  for (const i of sorted) if (out.length < n && !out.includes(i)) out.push(i);
  return out;
}

/** The caption title of a raw image: "Sol 5093, Navigation Camera (left)". */
export function rawTitle(i: Pick<RawItem, "sol" | "instrument">): string {
  return `Sol ${i.sol}, ${CAMERA[i.instrument] ?? i.instrument}`;
}

const CAMERA: Record<string, string> = {
  MAST_LEFT: "Mastcam (left)",
  MAST_RIGHT: "Mastcam (right)",
  NAV_LEFT_B: "Navigation Camera (left)",
  NAV_RIGHT_B: "Navigation Camera (right)",
  FHAZ_LEFT_B: "Front Hazard Camera (left)",
  RHAZ_LEFT_B: "Rear Hazard Camera (left)",
  MCZ_LEFT: "Mastcam-Z (left)",
  MCZ_RIGHT: "Mastcam-Z (right)",
  NAVCAM_LEFT: "Navigation Camera (left)",
  NAVCAM_RIGHT: "Navigation Camera (right)",
  FRONT_HAZCAM_LEFT_A: "Front Hazard Camera (left)",
  FRONT_HAZCAM_RIGHT_A: "Front Hazard Camera (right)",
  REAR_HAZCAM_LEFT: "Rear Hazard Camera (left)",
};
