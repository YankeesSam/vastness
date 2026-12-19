// T-104 (VN-EXT-009): fetches the Sun images chosen by tools/helioviewer/select.ts from Helioviewer (SDO/AIA 171,
// 256 px PNG; T-145 also SDO/HMI continuum for the same dates) into public/sun and writes data/sun.json (dates, image times, disk fraction, SHA-256). Run after
// tools/donki/build.ts:
//   node --experimental-strip-types --no-warnings tools/helioviewer/build.ts [--offline] [--check]
// --check verifies the files against data/sun.json with no network. Two requests per image, 1 s apart, cached; each image
// has a far-side companion half a synodic rotation away (T-203).

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";
import { PoliteClient } from "../net/polite.ts";
import { stableStringify } from "../ephem/main.ts";
import {
  backDates,
  backUsable,
  closestUrl,
  fileName,
  frontUsable,
  jp2HeaderUrl,
  readObserver,
  stereoUsable,
  wantsStereo,
  IMAGE_SCALE,
  LAYER,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  readClosest,
  screenshotUrl,
  selectDates,
  SIZE_PX,
  verifyImage,
  VIEWS,
  type StereoImage,
  type SunImage,
  type SunSource,
  type SunView,
  type SunManifest,
} from "./select.ts";

export const SUN_CREDIT =
  "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams; far side of 2011-2014 courtesy of STEREO/SECCHI consortium; Sun images rendered by Helioviewer.org (The Helioviewer Project)";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/sun.json"), "utf8")) as SunManifest;
    const fronts = [...m.images, ...(m.visible ?? [])];
    const extras = fronts.flatMap((i) => [...(i.back ? [i.back] : []), ...(i.stereo ?? [])]);
    const problems = [...fronts, ...extras].flatMap((e) => verifyImage(e, readFileSync(path(`public/sun/${e.file}`))));
    for (const p of problems) console.error(p);
    console.log(`sun: ${m.images.length} images, ${problems.length} problems`);
    if (problems.length) process.exit(1);
    return;
  }
  const donki = JSON.parse(readFileSync(path("public/spaceweather/donki.json"), "utf8")) as DonkiFile;
  const wanted = selectDates(donki, donki.span.end);
  // Helioviewer can be slow to render; give each request time, keep the budget to two per image
  const client = new PoliteClient({
    cacheDir: path(".cache/helioviewer"),
    name: "Helioviewer",
    offline: process.argv.includes("--offline"),
    budget: 14 * wanted.length + 2,
    timeoutMs: 180_000,
  });
  mkdirSync(path("public/sun"), { recursive: true });
  const retrieved: string[] = [];
  const end = donki.span.end;
  /** One image (its closest frame and its rendering), written to public/sun. */
  type Fetched = Omit<SunImage, "why" | "back" | "stereo"> & { id: string };
  const fetchOne = async (
    date: string,
    view: SunSource,
    usable: (imageDate: string) => boolean = () => true,
  ): Promise<Fetched | null> => {
    const closest = await client.get(closestUrl(date, view));
    const { id, imageDate, diskFraction } = readClosest(closest.body);
    if (!usable(imageDate)) return null;
    const res = await client.get(screenshotUrl(date, view), {}, true);
    const bytes = new Uint8Array(Buffer.from(res.body, "base64"));
    retrieved.push(res.retrieved.slice(0, 10));
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error(`${date}: ${bytes.length} bytes, over ${MAX_IMAGE_BYTES}`);
    const file = fileName(date, view);
    writeFileSync(path(`public/sun/${file}`), bytes);
    return {
      id,
      file,
      requested: date,
      imageDate,
      diskFraction,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    };
  };
  const strip = ({ id: _id, ...rest }: Fetched): Omit<SunImage, "why" | "back" | "stereo"> => rest;
  /** T-264: STEREO-A and B of the same moment as the front, with each spacecraft's place; null if either is missing. */
  const fetchStereo = async (front: Fetched): Promise<StereoImage[] | null> => {
    const out: StereoImage[] = [];
    for (const [src, craft] of [
      ["stereoA", "A"],
      ["stereoB", "B"],
    ] as const) {
      const f = await fetchOne(front.imageDate, src, (imageDate) => stereoUsable(front.imageDate, imageDate));
      if (!f) return null;
      const { lon, lat } = readObserver((await client.get(jp2HeaderUrl(f.id))).body);
      out.push({ ...strip(f), craft, observerLon: lon, observerLat: lat });
    }
    return out;
  };
  const skipped: string[] = [];
  const fetchView = async (view: SunView): Promise<SunImage[]> => {
    const out: SunImage[] = [];
    for (const w of wanted) {
      // T-264 (VN-EXT-035): a date whose nearest frame is far from it (an archive gap) has no image in this view
      const front = await fetchOne(w.date, view, (imageDate) => frontUsable(w.date, imageDate));
      if (!front) {
        skipped.push(`${view} ${w.date}`);
        continue;
      }
      const stereo = wantsStereo(view, front.imageDate) ? await fetchStereo(front) : null;
      // T-203 (D-033): otherwise the far side from the frame half a rotation from the front's own frame (later, else
      // earlier), when the archive has one
      let back: Fetched | null = null;
      if (!stereo)
        for (const d of backDates(front.imageDate, end)) {
          back = await fetchOne(d, view, (imageDate) => backUsable(d, imageDate));
          if (back) break;
        }
      out.push({ ...strip(front), why: w.why, ...(back ? { back: strip(back) } : {}), ...(stereo ? { stereo } : {}) });
      process.stdout.write(`\r${view} ${out.length}/${wanted.length} ${w.date}`);
    }
    return out;
  };
  const images = await fetchView("euv");
  const visible = await fetchView("visible");
  const all = [...images, ...visible].flatMap((i) => [i, ...(i.back ? [i.back] : []), ...(i.stereo ?? [])]);
  const keep = new Set(all.map((i) => i.file));
  for (const f of readdirSync(path("public/sun"))) if (!keep.has(f)) rmSync(path(`public/sun/${f}`));
  const total = [...new Map(all.map((i) => [i.file, i.bytes])).values()].reduce((s, b) => s + b, 0);
  if (total > MAX_TOTAL_BYTES) throw new Error(`total ${total} bytes, over ${MAX_TOTAL_BYTES}`);
  const manifest: SunManifest = {
    source: "https://api.helioviewer.org/v2 (takeScreenshot, getClosestImage)",
    credit: SUN_CREDIT,
    retrieved: retrieved.sort().at(-1) ?? "",
    layer: `${LAYER} (SDO AIA 171 Angstrom)`,
    sizePx: SIZE_PX,
    imageScale: IMAGE_SCALE,
    images,
    visibleLayer: `${VIEWS.visible.layer} (SDO HMI continuum)`,
    visible,
    archiveEnd: end,
  };
  writeFileSync(path("data/sun.json"), stableStringify(manifest));
  console.log(
    `\nsun: ${images.length} images, ${total} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
  console.log(`no frame near the date (left out): ${skipped.join(", ") || "none"}`);
  const want = images.filter((i) => wantsStereo("euv", i.imageDate));
  console.log(`STEREO far side: ${want.filter((i) => i.stereo).length} of ${want.length}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
