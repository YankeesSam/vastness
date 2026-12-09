// T-198 (VN-SCN-007): builds the optional Milky Way sky image. ESO's "The Milky Way panorama" (eso0932a, S. Brunier,
// CC BY 4.0, credit ESO/S. Brunier; the 6000 x 3000 JPEG) is downloaded once into .cache/milkyway, decoded by the
// Playwright Chromium the e2e suite uses (no image library), checked to be a galactic plate carree centred on the
// Galactic Centre against the Bright Star Catalogue (public/stars.bin), laid on the ecliptic J2000 sky
// (tools/sky/milkyway.ts) and encoded as public/milkyway.webp (2048 x 1024), described in data/milkyway.json:
//   npm run milkyway [-- --offline]

import { chromium } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { equatorialFromEcliptic } from "../../src/core/frames.ts";
import { galacticFromEquatorial, lonLatDeg } from "../../src/core/sky/galactic.ts";
import { decodeStars, STAR_STRIDE } from "../../src/core/sky/stars.ts";
import { stableStringify } from "../ephem/main.ts";
import { download } from "../topo/build.ts";
import { checkProjection, reproject, type Rgb, type Star } from "./milkyway.ts";

export const SOURCE = { name: "eso0932a", url: "https://cdn.eso.org/images/large/eso0932a.jpg" };
export const CREDIT = "ESO/S. Brunier";
const WIDTH = 2048;
const HEIGHT = 1024;
const QUALITY = 0.85;
/**
 * The placement (centre and roll) is searched within maxShiftDeg of l = b = 0 using the stars to V 4 (about 500); the
 * stars to V 2 (about 50, spread over the sky) must then each show a peak within maxDeg of the fitted place. The
 * panorama has 0.06 deg pixels and its bright stars are saturated discs several pixels wide; a flip, a scale error or
 * another projection gives offsets of degrees.
 */
const LIMITS = { maxShiftDeg: 5, fitMag: 4, checkMag: 2, searchDeg: 0.5, medianDeg: 0.1, maxDeg: 0.3 };

const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));

/**
 * Catalogue entries not in the panorama: T Coronae Borealis (HR 5958), a recurrent nova the Bright Star Catalogue
 * lists at V 2.0 (its outburst brightness), near V 10 between outbursts. Galactic l, b, degrees.
 */
const NOT_SHOWN = [{ name: "T CrB", l: 42.37, b: 48.16 }];

/** The brightest catalogue stars in galactic coordinates. */
function brightStars(): Star[] {
  const buf = readFileSync(path("public/stars.bin"));
  const set = decodeStars(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const out: Star[] = [];
  const eq = new Float64Array(3);
  const gal = new Float64Array(3);
  for (let k = 0; k < set.count; k++) {
    const o = STAR_STRIDE * k;
    const mag = set.data[o + 3]!;
    if (mag > LIMITS.fitMag) continue;
    galacticFromEquatorial(equatorialFromEcliptic(set.data.subarray(o, o + 3), eq), gal);
    const [l, b] = lonLatDeg(gal);
    if (NOT_SHOWN.some((n) => Math.abs(n.l - l) < 0.05 && Math.abs(n.b - b) < 0.05)) continue;
    out.push({ name: `V ${mag.toFixed(2)} at l ${l.toFixed(2)} b ${b.toFixed(2)}`, l, b, mag });
  }
  return out;
}

async function main(): Promise<void> {
  const offline = process.argv.includes("--offline");
  mkdirSync(path(".cache/milkyway"), { recursive: true });
  const file = path(".cache/milkyway/eso0932a.jpg");
  const retrieved = await download(SOURCE, file, offline);
  const jpeg = readFileSync(file);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const [w, h] = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${data}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      (globalThis as unknown as { mw: CanvasRenderingContext2D }).mw = g;
      return [c.width, c.height];
    }, jpeg.toString("base64"));
    if (w !== 2 * h) throw new Error(`${SOURCE.name}: ${w} x ${h} is not a 2:1 full-sky plate carree`);
    // the pixels come back in bands of rows (base64 through the DevTools protocol), RGBA to RGB
    const src: Rgb = { width: w, height: h, rgb: new Uint8Array(w * h * 3) };
    const BAND = 250;
    for (let y0 = 0; y0 < h; y0 += BAND) {
      const rows = Math.min(BAND, h - y0);
      const b64 = await page.evaluate(
        ([y, n]) => {
          const g = (globalThis as unknown as { mw: CanvasRenderingContext2D }).mw;
          const d = g.getImageData(0, y as number, g.canvas.width, n as number).data;
          let s = "";
          for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode(...d.subarray(i, i + 0x8000));
          return btoa(s);
        },
        [y0, rows] as const,
      );
      const rgba = Buffer.from(b64, "base64");
      for (let k = 0, o = y0 * w * 3; k < rgba.length; k += 4, o += 3) {
        src.rgb[o] = rgba[k]!;
        src.rgb[o + 1] = rgba[k + 1]!;
        src.rgb[o + 2] = rgba[k + 2]!;
      }
    }

    const stars = brightStars();
    const check = checkProjection(src, stars, LIMITS);
    for (const o of check.offsets) console.log(`  ${o.name}: ${o.deg.toFixed(3)} deg`);
    const { l0, b0, roll } = check.placement;
    console.log(
      `projection check: centre l ${l0} b ${b0} roll ${roll}, ${check.offsets.length} stars, median ${check.medianDeg.toFixed(3)} deg, max ${check.maxDeg.toFixed(3)} deg`,
    );
    if (!check.ok) throw new Error(`${SOURCE.name}: the catalogue's stars do not fit a plate carree near galactic`);

    const out = reproject(src, WIDTH, HEIGHT, check.placement);
    const rgba = new Uint8Array(WIDTH * HEIGHT * 4);
    for (let k = 0, o = 0; k < out.rgb.length; k += 3, o += 4) {
      rgba[o] = out.rgb[k]!;
      rgba[o + 1] = out.rgb[k + 1]!;
      rgba[o + 2] = out.rgb[k + 2]!;
      rgba[o + 3] = 255;
    }
    const webp = await page.evaluate(
      ([data, ww, hh, q]) => {
        const bin = atob(data as string);
        const px = new Uint8ClampedArray(bin.length);
        for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
        const c = document.createElement("canvas");
        c.width = ww as number;
        c.height = hh as number;
        c.getContext("2d")!.putImageData(new ImageData(px, ww as number, hh as number), 0, 0);
        return c.toDataURL("image/webp", q as number).split(",")[1]!;
      },
      [Buffer.from(rgba).toString("base64"), WIDTH, HEIGHT, QUALITY] as const,
    );
    const bytes = Buffer.from(webp, "base64");
    if (bytes.subarray(8, 12).toString("latin1") !== "WEBP") throw new Error("the browser did not encode WebP");
    writeFileSync(path("public/milkyway.webp"), bytes);
    const manifest = {
      file: "milkyway.webp",
      width: WIDTH,
      height: HEIGHT,
      frame:
        "ecliptic J2000 plate carree: column i at longitude 360 (i + 0.5) / width, row j at latitude 90 - 180 (j + 0.5) / height",
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      source: {
        title: "The Milky Way panorama (eso0932a)",
        url: SOURCE.url,
        page: "https://www.eso.org/public/images/eso0932a/",
        retrieved,
        credit: CREDIT,
        licence: "CC BY 4.0",
        sourceSha256: createHash("sha256").update(jpeg).digest("hex"),
        projection:
          "plate carree in a frame near galactic, longitude rising to the left; its rotation from galactic fitted (check.placement: l0, b0 of the centre, roll about it, degrees)",
      },
      check: {
        fitStars: stars.length,
        fitMagnitude: LIMITS.fitMag,
        checkedStars: check.offsets.length,
        checkMagnitude: LIMITS.checkMag,
        placement: check.placement,
        medianDeg: Number(check.medianDeg.toFixed(3)),
        maxDeg: Number(check.maxDeg.toFixed(3)),
      },
    };
    writeFileSync(path("data/milkyway.json"), stableStringify(manifest));
    console.log(`public/milkyway.webp: ${WIDTH} x ${HEIGHT}, ${(bytes.length / 1024).toFixed(0)} kB`);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
