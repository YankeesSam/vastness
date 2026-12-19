// T-123 (VN-EXT-021): fetches the mission images chosen in tools/nasaimages/wanted.ts from the NASA Image and Video
// Library (metadata from search?nasa_id=, the JPEG list from asset/), refuses items that state someone else's rights,
// shrinks each to MAX_SIDE with the Playwright Chromium the e2e suite uses (no image library), and writes
// public/images and data/images.json:
//   node --experimental-strip-types --no-warnings tools/nasaimages/build.ts [--offline] [--check]
// --check verifies the files against data/images.json with no network. Requests one at a time, 1 s apart, cached.

import { chromium, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { PoliteClient } from "../net/polite.ts";
import { jpegSize } from "../textures/fetch.ts";
import {
  API,
  assetUrl,
  creditFor,
  displayTitle,
  fileName,
  fitSize,
  LIBRARY_CREDIT,
  MAX_SIDE,
  MAX_TOTAL_BYTES,
  parseSearch,
  pickAsset,
  QUALITY,
  rightsProblem,
  searchUrl,
  verifyImage,
  type ImagesManifest,
  type MissionImage,
} from "./parse.ts";
import { WANTED } from "./wanted.ts";
import { parseRawFeed, pickRaw, RAW_ROVERS, rawFeedUrl, rawTitle } from "./raw.ts";

/** Downloads a JPEG (cached) and shrinks it to MAX_SIDE in the browser page. */
async function shrink(
  page: Page,
  client: PoliteClient,
  href: string,
): Promise<{ bytes: Uint8Array; size: { width: number; height: number } }> {
  const src = new Uint8Array(Buffer.from((await client.get(href, {}, true)).body, "base64"));
  const s0 = jpegSize(src);
  if (!s0) throw new Error(`${href}: not a JPEG`);
  const size = fitSize(s0.width, s0.height);
  const jpeg = await page.evaluate(
    async ([data, w, h, q]) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${data}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w as number;
      c.height = h as number;
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, w as number, h as number);
      return c.toDataURL("image/jpeg", q as number).split(",")[1]!;
    },
    [Buffer.from(src).toString("base64"), size.width, size.height, QUALITY] as const,
  );
  return { bytes: new Uint8Array(Buffer.from(jpeg, "base64")), size };
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/images.json"), "utf8")) as ImagesManifest;
    const all = Object.values(m.craft).flat();
    const problems = all.flatMap((e) => verifyImage(e, readFileSync(path(`public/images/${e.file}`))));
    for (const p of problems) console.error(p);
    console.log(`nasaimages: ${all.length} images, ${problems.length} problems`);
    if (problems.length) process.exit(1);
    return;
  }
  const client = new PoliteClient({
    cacheDir: path(".cache/nasaimages"),
    name: "NASA Images",
    offline: process.argv.includes("--offline"),
    budget: 200,
    timeoutMs: 120_000,
  });
  const dir = path("public/images");
  mkdirSync(dir, { recursive: true });
  const craft: Record<string, MissionImage[]> = {};
  const retrieved: string[] = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const [id, wanted] of Object.entries(WANTED)) {
      craft[id] = [];
      for (const w of wanted) {
        const search = await client.get(searchUrl(w.id));
        retrieved.push(search.retrieved.slice(0, 10));
        const meta = parseSearch(JSON.parse(search.body), w.id);
        const rights = rightsProblem(meta);
        if (rights) throw new Error(rights);
        const href = pickAsset(JSON.parse((await client.get(assetUrl(w.id))).body), w.id);
        const { bytes, size } = await shrink(page, client, href);
        const e: MissionImage = {
          nasaId: w.id,
          title: displayTitle(meta, w.title),
          credit: w.credit ?? creditFor(meta),
          date: meta.date,
          file: fileName(w.id),
          ...size,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          bytes: bytes.length,
        };
        const problems = verifyImage(e, bytes);
        if (problems.length) throw new Error(`${href}: ${problems.join("; ")}`);
        writeFileSync(`${dir}/${e.file}`, bytes);
        craft[id].push(e);
        console.log(`${id} ${w.id} ${size.width}x${size.height} ${bytes.length} B  ${e.credit}  ${e.title}`);
      }
    }
    // T-139 (VN-EXT-030): the operating rovers' newest raw images, after their library images
    for (const [id, rover] of Object.entries(RAW_ROVERS)) {
      const feed = await client.get(rawFeedUrl(rover));
      retrieved.push(feed.retrieved.slice(0, 10));
      for (const r of pickRaw(rover, parseRawFeed(rover, JSON.parse(feed.body)))) {
        const { bytes, size } = await shrink(page, client, r.url);
        const e: MissionImage = {
          nasaId: r.imageId,
          title: rawTitle(r),
          credit: r.credit,
          date: r.date,
          file: fileName(r.imageId),
          ...size,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          bytes: bytes.length,
          raw: true,
          sol: r.sol,
        };
        const problems = verifyImage(e, bytes);
        if (problems.length) throw new Error(`${r.url}: ${problems.join("; ")}`);
        writeFileSync(`${dir}/${e.file}`, bytes);
        (craft[id] ??= []).push(e);
        console.log(`${id} raw ${r.imageId} ${size.width}x${size.height} ${bytes.length} B  ${e.credit}  ${e.title}`);
      }
    }
  } finally {
    await browser.close();
  }
  const all = Object.values(craft).flat();
  const keep = new Set(all.map((i) => i.file));
  for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(`${dir}/${f}`);
  const total = all.reduce((s, i) => s + i.bytes, 0);
  if (total > MAX_TOTAL_BYTES) throw new Error(`total ${total} bytes, over ${MAX_TOTAL_BYTES}`);
  const manifest: ImagesManifest = {
    source: `${API} (search?nasa_id= and asset/), the ~medium JPEG shrunk to ${MAX_SIDE} px on the longest side; rover raw images from the mars.nasa.gov raw-image feeds (T-139)`,
    credit: LIBRARY_CREDIT,
    retrieved: retrieved.sort().at(-1) ?? "",
    maxSide: MAX_SIDE,
    craft,
  };
  writeFileSync(path("data/images.json"), stableStringify(manifest));
  console.log(
    `nasaimages: ${all.length} images, ${total} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
