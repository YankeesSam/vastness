// T-119 (VN-EXT-017): fetches the full-disc Earth images chosen by tools/epic/parse.ts from NASA EPIC (the day lists
// from the API, the 2048x2048 JPEG from the archive), shrinks each to 512x512 with the Playwright Chromium the e2e
// suite uses (no image library), and writes public/earth/epic and data/epic.json. Run after tools/donki/build.ts:
//   node --experimental-strip-types --no-warnings tools/epic/build.ts [--offline] [--check]
// --check verifies the files against data/epic.json with no network. Requests one at a time, 1 s apart, cached.

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { DonkiFile } from "../../src/core/spaceweather/types.ts";
import { stableStringify } from "../ephem/main.ts";
import { PoliteClient } from "../net/polite.ts";
import {
  allUrl,
  API,
  ARCHIVE,
  dayUrl,
  EPIC_CREDIT,
  fileName,
  imageUrl,
  MAX_TOTAL_BYTES,
  nearbyAvailable,
  parseAvailable,
  parseDay,
  pickShot,
  QUALITY,
  selectDates,
  SIZE,
  verifyImage,
  type EpicImage,
  type EpicShot,
  type EpicManifest,
} from "./parse.ts";

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  if (process.argv.includes("--check")) {
    const m = JSON.parse(readFileSync(path("data/epic.json"), "utf8")) as EpicManifest;
    const problems = m.images.flatMap((e) => verifyImage(e, readFileSync(path(`public/earth/epic/${e.file}`))));
    for (const p of problems) console.error(p);
    console.log(`epic: ${m.images.length} images, ${problems.length} problems`);
    if (problems.length) process.exit(1);
    return;
  }
  const donki = JSON.parse(readFileSync(path("public/spaceweather/donki.json"), "utf8")) as DonkiFile;
  const client = new PoliteClient({
    cacheDir: path(".cache/epic"),
    name: "EPIC",
    offline: process.argv.includes("--offline"),
    budget: 400,
    timeoutMs: 120_000,
  });
  const available = parseAvailable(JSON.parse((await client.get(allUrl())).body));
  const wanted = selectDates(donki, available, donki.span.end);
  const dir = path("public/earth/epic");
  mkdirSync(dir, { recursive: true });
  const images: EpicImage[] = [];
  const retrieved: string[] = [];
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const w of wanted) {
      // a listed day can come back empty: try the next nearest listed days
      let shot: EpicShot | null = null;
      for (const d of nearbyAvailable(available, w.date)) {
        const day = await client.get(dayUrl(d));
        shot = pickShot(parseDay(JSON.parse(day.body)));
        if (shot) {
          retrieved.push(day.retrieved.slice(0, 10));
          break;
        }
        console.log(`\n${dayUrl(d)}: listed, but no images`);
      }
      if (!shot) throw new Error(`${w.date}: no EPIC images within the shift window`);
      if (images.some((i) => i.image === shot.image)) continue;
      const res = await client.get(imageUrl(shot), {}, true);
      const jpeg = await page.evaluate(
        async ([data, size, q]) => {
          const img = new Image();
          img.src = `data:image/jpeg;base64,${data}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = size as number;
          c.height = size as number;
          const g = c.getContext("2d")!;
          g.imageSmoothingQuality = "high";
          g.drawImage(img, 0, 0, size as number, size as number);
          return c.toDataURL("image/jpeg", q as number).split(",")[1]!;
        },
        [res.body, SIZE, QUALITY] as const,
      );
      const bytes = new Uint8Array(Buffer.from(jpeg, "base64"));
      const e: EpicImage = {
        ...shot,
        file: fileName(shot),
        why: w.why,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
      };
      const problems = verifyImage(e, bytes);
      if (problems.length) throw new Error(`${imageUrl(shot)}: ${problems.join("; ")}`);
      writeFileSync(`${dir}/${e.file}`, bytes);
      images.push(e);
      process.stdout.write(`\r${images.length}/${wanted.length} ${shot.time}`);
    }
  } finally {
    await browser.close();
  }
  const keep = new Set(images.map((i) => i.file));
  for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(`${dir}/${f}`);
  const total = images.reduce((s, i) => s + i.bytes, 0);
  if (total > MAX_TOTAL_BYTES) throw new Error(`total ${total} bytes, over ${MAX_TOTAL_BYTES}`);
  const manifest: EpicManifest = {
    source: `${API} (day lists) and ${ARCHIVE} (2048x2048 JPEG, natural colour), shrunk to ${SIZE}x${SIZE}`,
    credit: EPIC_CREDIT,
    retrieved: retrieved.sort().at(-1) ?? "",
    size: SIZE,
    images,
  };
  writeFileSync(path("data/epic.json"), stableStringify(manifest));
  console.log(
    `\nepic: ${images.length} images, ${total} bytes; ${client.requests} requests, ${client.cacheHits} cached`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
