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
  type SunImage,
  type SunView,
  type SunManifest,
} from "./select.ts";

export const SUN_CREDIT =
  "Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams; Sun images rendered by Helioviewer.org (The Helioviewer Project)";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/sun.json"), "utf8")) as SunManifest;
    const fronts = [...m.images, ...(m.visible ?? [])];
    const problems = [...fronts, ...fronts.flatMap((i) => (i.back ? [i.back] : []))].flatMap((e) =>
      verifyImage(e, readFileSync(path(`public/sun/${e.file}`))),
    );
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
    budget: 8 * wanted.length + 2,
    timeoutMs: 180_000,
  });
  mkdirSync(path("public/sun"), { recursive: true });
  const retrieved: string[] = [];
  const end = donki.span.end;
  /** One image (its closest frame and its rendering), written to public/sun. */
  const fetchOne = async (
    date: string,
    view: SunView,
    usable: (imageDate: string) => boolean = () => true,
  ): Promise<Omit<SunImage, "why" | "back"> | null> => {
    const closest = await client.get(closestUrl(date, view));
    const { imageDate, diskFraction } = readClosest(closest.body);
    if (!usable(imageDate)) return null;
    const res = await client.get(screenshotUrl(date, view), {}, true);
    const bytes = new Uint8Array(Buffer.from(res.body, "base64"));
    retrieved.push(res.retrieved.slice(0, 10));
    if (bytes.length > MAX_IMAGE_BYTES) throw new Error(`${date}: ${bytes.length} bytes, over ${MAX_IMAGE_BYTES}`);
    const file = fileName(date, view);
    writeFileSync(path(`public/sun/${file}`), bytes);
    return {
      file,
      requested: date,
      imageDate,
      diskFraction,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
    };
  };
  const fetchView = async (view: SunView): Promise<SunImage[]> => {
    const out: SunImage[] = [];
    for (const w of wanted) {
      const front = (await fetchOne(w.date, view))!;
      // T-203 (D-033): the far side, from the frame half a rotation from the front's own frame (later, else earlier),
      // when the archive has one
      let back: Omit<SunImage, "why" | "back"> | null = null;
      for (const d of backDates(front.imageDate, end)) {
        back = await fetchOne(d, view, (imageDate) => backUsable(d, imageDate));
        if (back) break;
      }
      out.push({ ...front, why: w.why, ...(back ? { back } : {}) });
      process.stdout.write(`\r${view} ${out.length}/${wanted.length} ${w.date}`);
    }
    return out;
  };
  const images = await fetchView("euv");
  const visible = await fetchView("visible");
  const all = [...images, ...visible].flatMap((i) => (i.back ? [i, i.back] : [i]));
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
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
