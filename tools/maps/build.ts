// T-164 (VN-EXT-023): builds the global maps of Pluto, Charon and Ceres into public/textures and their entries in
// data/textures.json (marked `built`, so tools/textures/fetch.ts only verifies them). Each USGS mosaic (80 to 310 MB)
// is downloaded once into .cache/maps and read row by row, reduced to WIDTH x HEIGHT, its landmarks checked, unimaged
// cells set to the imaged mean, tinted with the catalogue colour and encoded as JPEG by the Playwright Chromium the
// e2e suite uses (as tools/topo):
//   npm run maps [-- --offline] [--only=999]

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, openSync, readFileSync, readSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import type { TextureManifest } from "../textures/fetch.ts";
import { download, png } from "../topo/build.ts";
import { readTiff, Reducer, type Grid } from "../topo/grid.ts";
import { checkAnchors, fillPlain, HEIGHT, imaged, SOURCES, tint, WIDTH, type MapSource } from "./maps.ts";

const QUALITY = 0.85;

function readGrid(s: MapSource, file: string): Grid {
  const fd = openSync(file, "r");
  const read = (at: number, n: number): Uint8Array => {
    const b = new Uint8Array(n);
    if (readSync(fd, b, 0, n, at) !== n) throw new Error(`${s.name}: file too short`);
    return b;
  };
  const info = readTiff(read);
  if (info.bytes !== 1) throw new Error(`${s.name}: not an 8-bit mosaic`);
  // 0 is the mosaics' no-data value (GDAL_NODATA)
  const r = new Reducer(info.width, info.height, WIDTH, HEIGHT, 0);
  for (let j = 0; j < info.height; j++) r.add(read(info.offset + j * info.width, info.width));
  return r.finish(s.west, 1, Number.NaN);
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const only = process.argv
    .find((a) => a.startsWith("--only="))
    ?.slice(7)
    .split(",")
    .map(Number);
  const manifestPath = path("data/textures.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as TextureManifest;
  const catalog = JSON.parse(readFileSync(path("data/catalog.json"), "utf8")) as {
    objects: { id: number; colour?: string }[];
  };
  mkdirSync(path(".cache/maps"), { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const s of SOURCES) {
      if (only && !only.includes(s.id)) continue;
      const cached = path(`.cache/maps/${s.name}.tif`);
      const retrieved = await download(s, cached, process.argv.includes("--offline"));
      const g = readGrid(s, cached);
      const { mean, share } = imaged(g);
      fillPlain(g, mean);
      const problems = checkAnchors(s, g, mean);
      if (problems.length) throw new Error(problems.join("; "));
      const colour = catalog.objects.find((o) => o.id === s.id)?.colour ?? "#ffffff";
      const image = png(Buffer.from(tint(g, colour)), WIDTH, HEIGHT);
      const jpeg = await page.evaluate(
        async ([data, q]) => {
          const img = new Image();
          img.src = `data:image/png;base64,${data}`;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width;
          c.height = img.height;
          c.getContext("2d")!.drawImage(img, 0, 0);
          return c.toDataURL("image/jpeg", q as number).split(",")[1]!;
        },
        [image.toString("base64"), QUALITY] as const,
      );
      const bytes = Buffer.from(jpeg, "base64");
      const file = `${s.name}.jpg`;
      writeFileSync(path(`public/textures/${file}`), bytes);
      manifest.bodies[String(s.id)] = {
        file,
        url: s.url,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        bytes: bytes.length,
        width: WIDTH,
        height: HEIGHT,
        credit: s.credit,
        built: `tools/maps (retrieved ${retrieved}; ${Math.round(100 * share)} percent imaged, the rest the imaged mean; tinted ${colour})`,
      };
      console.log(`${s.name}: ${Math.round(100 * share)}% imaged, mean ${mean.toFixed(0)}, ${bytes.length} bytes`);
    }
  } finally {
    await browser.close();
  }
  writeFileSync(manifestPath, stableStringify(manifest));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
