// T-118 (VN-EXT-016): fetches the daily Earth images chosen by tools/gibs/parse.ts from NASA GIBS (WMS GetMap, whole
// globe, 2048x1024 JPEG) into public/earth/gibs and writes data/gibs.json (dates, layers, SHA-256). Run after
// tools/donki/build.ts:
//   node --experimental-strip-types --no-warnings tools/gibs/build.ts [--offline] [--check]
// --check verifies the files against data/gibs.json with no network. One request per image, 1 s apart, cached.
// T-233 (D-019): each image is decoded in headless Chromium (as tools/maps does) to measure its black share; a mostly
// black VIIRS SNPP day is fetched again from NOAA-20 (one more request) and the less black kept.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";
import { stableStringify } from "../ephem/main.ts";
import { PoliteClient } from "../net/polite.ts";
import {
  blackFraction,
  brightestChannel,
  chooseImage,
  fallbackLayer,
  fileName,
  GIBS_CREDIT,
  HEIGHT,
  layerFor,
  MAX_BLACK_FRACTION,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  selectDates,
  verifyImage,
  WIDTH,
  WMS,
  wmsUrl,
  type EarthImage,
  type EarthManifest,
} from "./parse.ts";

/** The decoded image scaled to w x h (512x256 is enough for a share), as RGBA. */
export async function decodeSmall(page: Page, jpeg: Uint8Array, w = 512, h = 256): Promise<Uint8Array> {
  const data = await page.evaluate(
    async ([b64, w, h]) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d")!;
      x.drawImage(img, 0, 0, w, h);
      return Array.from(x.getImageData(0, 0, w, h).data);
    },
    [Buffer.from(jpeg).toString("base64"), w, h] as const,
  );
  return Uint8Array.from(data);
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/gibs.json"), "utf8")) as EarthManifest;
    const problems = m.images.flatMap((e) => verifyImage(e, readFileSync(path(`public/earth/gibs/${e.file}`))));
    for (const p of problems) console.error(p);
    console.log(`gibs: ${m.images.length} images, ${problems.length} problems`);
    if (problems.length) process.exit(1);
    return;
  }
  const donki = JSON.parse(readFileSync(path("public/spaceweather/donki.json"), "utf8")) as DonkiFile;
  const wanted = selectDates(donki, donki.span.end);
  const client = new PoliteClient({
    cacheDir: path(".cache/gibs"),
    name: "GIBS",
    offline: process.argv.includes("--offline"),
    budget: 2 * wanted.length + 2,
    timeoutMs: 120_000,
  });
  const dir = path("public/earth/gibs");
  mkdirSync(dir, { recursive: true });
  const images: EarthImage[] = [];
  const retrieved: string[] = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const w of wanted) {
      const tried: { layer: string; bytes: Uint8Array; black: number }[] = [];
      for (let layer: string | null = layerFor(w.date); layer; layer = fallbackLayer(w.date, layer)) {
        const res = await client.get(wmsUrl(w.date, layer), {}, true);
        const bytes = new Uint8Array(Buffer.from(res.body, "base64"));
        retrieved.push(res.retrieved.slice(0, 10));
        const black = blackFraction(brightestChannel(await decodeSmall(page, bytes)));
        tried.push({ layer, bytes, black });
        if (chooseImage(tried).black <= MAX_BLACK_FRACTION) break;
      }
      const { layer, bytes, black } = chooseImage(tried);
      if (tried.length > 1) {
        const was = tried.map((t) => `${t.layer} ${(100 * t.black).toFixed(0)}%`).join(", ");
        console.log(`\n${w.date}: black ${was}; kept ${layer}`);
      }
      if (bytes.length > MAX_IMAGE_BYTES) throw new Error(`${w.date}: ${bytes.length} bytes, over ${MAX_IMAGE_BYTES}`);
      const e: EarthImage = {
        file: fileName(w.date),
        date: w.date,
        layer,
        why: w.why,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
      };
      const problems = verifyImage(e, bytes);
      if (problems.length) throw new Error(`${wmsUrl(w.date, layer)}: ${problems.join("; ")}`);
      if (black > MAX_BLACK_FRACTION) console.log(`\n${w.date}: still ${(100 * black).toFixed(0)}% black`);
      writeFileSync(`${dir}/${e.file}`, bytes);
      images.push(e);
      process.stdout.write(`\r${images.length}/${wanted.length} ${w.date}`);
    }
  } finally {
    await browser.close();
  }
  const keep = new Set(images.map((i) => i.file));
  for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(`${dir}/${f}`);
  const total = images.reduce((s, i) => s + i.bytes, 0);
  if (total > MAX_TOTAL_BYTES) throw new Error(`total ${total} bytes, over ${MAX_TOTAL_BYTES}`);
  const manifest: EarthManifest = {
    source: `${WMS} (WMS 1.3.0 GetMap, EPSG:4326, "best" imagery)`,
    credit: GIBS_CREDIT,
    retrieved: retrieved.sort().at(-1) ?? "",
    width: WIDTH,
    height: HEIGHT,
    projection: "equirectangular (EPSG:4326 plate carree), 180 W at the left edge, north up",
    images,
  };
  writeFileSync(path("data/gibs.json"), stableStringify(manifest));
  console.log(
    `\ngibs: ${images.length} images, ${total} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
