// T-257 (VN-SCN-018): builds Earth's night-lights map, public/textures/earth-night.jpg, and its manifest
// data/nightlights.json from NASA's Black Marble 2016 colour composite (0.1 degree, 3600 x 1800, public domain).
// The composite shows the land and ice faintly blue under moonlight as well as the lights. Only the lights are
// wanted (the map is added as light on the night side), so the blue background is masked out (nightMask), the image
// reduced to 2048 x 1024, its landmarks checked and encoded as JPEG by the Playwright Chromium the e2e suite uses:
//   npm run nightlights [-- --offline]

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { download, png } from "../topo/build.ts";

export const WIDTH = 2048;
export const HEIGHT = 1024;
const QUALITY = 0.85;

export const SOURCE = {
  name: "BlackMarble_2016_01deg",
  url: "https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_01deg.jpg",
};

const smooth = (x: number, a: number, b: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How much of a Black Marble pixel (0..255 sRGB) is city light, 0 to 1. Lights are warm (red above blue) or, at
 * their saturated cores, near white and bright; the moonlit land, ice and ocean are blue and dim (the brightest,
 * Antarctic ice, about 60, 62, 100).
 */
export function nightMask(r: number, g: number, b: number): number {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return smooth(lum, 18, 60) * Math.max(smooth(r - b, 2, 18), smooth(lum, 170, 230));
}

/** Applies nightMask to RGBA pixels, returning RGB. */
export function maskLights(rgba: Uint8Array | Uint8ClampedArray): Uint8Array {
  const n = rgba.length / 4;
  const out = new Uint8Array(3 * n);
  for (let i = 0; i < n; i++) {
    const r = rgba[4 * i]!;
    const g = rgba[4 * i + 1]!;
    const b = rgba[4 * i + 2]!;
    const m = nightMask(r, g, b);
    out[3 * i] = Math.round(r * m);
    out[3 * i + 1] = Math.round(g * m);
    out[3 * i + 2] = Math.round(b * m);
  }
  return out;
}

/** Places checked on the masked map: lit cities, and dark ocean and ice. Longitude east, -180 at the left edge. */
export const ANCHORS: readonly { name: string; lat: number; lon: number; lit: boolean }[] = [
  { name: "Cairo", lat: 30.04, lon: 31.24, lit: true },
  { name: "Tokyo", lat: 35.68, lon: 139.69, lit: true },
  { name: "New York", lat: 40.71, lon: -74.0, lit: true },
  { name: "London", lat: 51.51, lon: -0.13, lit: true },
  { name: "Pacific Ocean", lat: 0, lon: -140, lit: false },
  { name: "Antarctic ice", lat: -80, lon: 0, lit: false },
  { name: "Greenland ice", lat: 75, lon: -40, lit: false },
  { name: "Sahara", lat: 23, lon: 10, lit: false },
];

/** The brightest masked value (max of R, G, B) within `r` pixels of a place. */
export function brightestNear(rgb: Uint8Array, w: number, h: number, lat: number, lon: number, r = 3): number {
  const x0 = Math.floor(((lon + 180) / 360) * w);
  const y0 = Math.floor(((90 - lat) / 180) * h);
  let best = 0;
  for (let y = Math.max(0, y0 - r); y <= Math.min(h - 1, y0 + r); y++)
    for (let dx = -r; dx <= r; dx++) {
      const x = (((x0 + dx) % w) + w) % w;
      const k = 3 * (y * w + x);
      best = Math.max(best, rgb[k]!, rgb[k + 1]!, rgb[k + 2]!);
    }
  return best;
}

/** Landmark problems on the masked map; empty when lit places are lit (> 120) and dark ones dark (< 8). */
export function checkAnchors(rgb: Uint8Array, w: number, h: number): string[] {
  const out: string[] = [];
  for (const a of ANCHORS) {
    const v = brightestNear(rgb, w, h, a.lat, a.lon);
    if (a.lit && v <= 120) out.push(`${a.name}: ${v}, expected lit`);
    if (!a.lit && v >= 8) out.push(`${a.name}: ${v}, expected dark`);
  }
  return out;
}

export interface NightManifest {
  source: string;
  licence: string;
  credit: string;
  retrieved: string;
  projection: string;
  file: string;
  url: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  built: string;
}

async function main(): Promise<void> {
  const root = new URL("../../", import.meta.url);
  const path = (p: string) => fileURLToPath(new URL(p, root));
  mkdirSync(path(".cache/maps"), { recursive: true });
  const cached = path(`.cache/maps/${SOURCE.name}.jpg`);
  const retrieved = await download(SOURCE, cached, process.argv.includes("--offline"));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const pixels = await page.evaluate(
      async ([data, w, h]) => {
        const img = new Image();
        img.src = `data:image/jpeg;base64,${data}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = w as number;
        c.height = h as number;
        const ctx = c.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, w as number, h as number);
        const d = ctx.getImageData(0, 0, w as number, h as number).data;
        let s = "";
        for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
        return btoa(s);
      },
      [readFileSync(cached).toString("base64"), WIDTH, HEIGHT] as const,
    );
    const rgb = maskLights(Buffer.from(pixels, "base64"));
    const problems = checkAnchors(rgb, WIDTH, HEIGHT);
    if (problems.length) throw new Error(problems.join("; "));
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
      [png(rgb, WIDTH, HEIGHT).toString("base64"), QUALITY] as const,
    );
    const bytes = Buffer.from(jpeg, "base64");
    const file = "earth-night.jpg";
    writeFileSync(path(`public/textures/${file}`), bytes);
    const manifest: NightManifest = {
      source:
        "NASA Earth Observatory, Earth at Night: Black Marble 2016 colour composite, 0.1 degree (image 144898), from Suomi NPP VIIRS day-night band data (Miguel Román, NASA GSFC)",
      licence: "public domain (NASA imagery, https://www.nasa.gov/nasa-brand-center/images-and-media/)",
      credit: "Night lights: NASA Earth Observatory Black Marble 2016 (Suomi NPP VIIRS)",
      retrieved,
      projection: "equirectangular, longitude -180 at the left edge to +180 east at the right, north up",
      file,
      url: SOURCE.url,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      bytes: bytes.length,
      width: WIDTH,
      height: HEIGHT,
      built:
        "tools/textures/night.ts: reduced from 3600 x 1800, the moonlit blue land, ice and ocean masked out (nightMask)",
    };
    writeFileSync(path("data/nightlights.json"), stableStringify(manifest));
    console.log(`${file}: ${bytes.length} bytes`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e: unknown) => {
    console.error((e as Error).message);
    process.exit(1);
  });
}
