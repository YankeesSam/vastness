// T-096 (VN-CAT-006, VN-PRF-004, VN-DOC-002): builds public/models (one binary glTF per spacecraft model, at most 1 MB,
// in metres) and data/models.json from the models NASA publishes. Sources are downloaded one at a time into
// .cache/models/src and checked against the SHA-256 recorded in data/models.json; textures are scaled and encoded as
// WebP by the Playwright Chromium the e2e suite uses, so no image library is needed:
//   npm run models [-- --offline] [--only=cassini] | -- --check (verify public/models against the manifest, no network)

import { chromium, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stableStringify } from "../ephem/main.ts";
import { readGlb, type Image } from "./glb.ts";
import { cellSheets, isDefaultCube, reduce, writeGlb } from "./reduce.ts";
import { SOURCES, type ModelSource } from "./sources.ts";

export const MAX_BYTES = 1_000_000;
/** Most triangles and the largest texture edge to start from; both come down until the file fits. */
const TRIANGLES = 30_000;
const EDGE = 512;
const QUALITY = 0.8;
const USER_AGENT = "vastness-models-fetch (+https://github.com/YankeesSam/vastness)";

export type Axis = [number, number, number];

/** Directions from the spacecraft, and ecliptic north. */
export type Target = "sun" | "earth" | "north";

export interface ModelEntry {
  file: string;
  /** Catalog IDs drawn with it. */
  ids: number[];
  bytes: number;
  sha256: string;
  triangles: number;
  /** Bounding radius about the model's origin, m. */
  radius_m: number;
  size_m: Axis;
  /** Conventional attitude: a model axis held on a target, a second one as near its own as it goes. */
  primary: { axis: Axis; target: Target };
  secondary: { axis: Axis; target: Target };
  credit: string;
  /** T-142: set where the model stands in for another spacecraft. */
  note?: string;
  page: string;
  url: string;
  source_sha256: string;
  retrieved: string;
}

export interface ModelManifest {
  licence: string;
  models: Record<string, ModelEntry>;
}

const sha = (b: Uint8Array): string => createHash("sha256").update(b).digest("hex");

/** Problems with one model file against its entry; empty when it matches. */
export function verifyModel(e: ModelEntry, b: Uint8Array): string[] {
  const out: string[] = [];
  if (sha(b) !== e.sha256) out.push(`${e.file}: sha256 ${sha(b)}, expected ${e.sha256}`);
  if (b.length !== e.bytes) out.push(`${e.file}: ${b.length} bytes, expected ${e.bytes}`);
  return out;
}

async function download(s: ModelSource, dir: string, offline: boolean): Promise<{ bytes: Buffer; retrieved: string }> {
  const file = `${dir}/${s.file}-source.glb`;
  const meta = `${file}.meta.json`;
  if (!existsSync(file) || !existsSync(meta)) {
    if (offline) throw new Error(`${s.file}: offline and not cached`);
    await new Promise((r) => setTimeout(r, 1000));
    const res = await fetch(s.url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(300_000) });
    if (res.status !== 200) throw new Error(`${s.file}: HTTP ${res.status}`);
    const b = Buffer.from(await res.arrayBuffer());
    const retrieved = new Date(res.headers.get("date") ?? Date.now()).toISOString().slice(0, 10);
    writeFileSync(file, b);
    writeFileSync(meta, JSON.stringify({ url: s.url, retrieved }));
  }
  return {
    bytes: readFileSync(file),
    retrieved: (JSON.parse(readFileSync(meta, "utf8")) as { retrieved: string }).retrieved,
  };
}

/** The image scaled to at most `edge` pixels, WebP. */
async function encode(page: Page, im: Image, edge: number): Promise<Image> {
  const data = await page.evaluate(
    async ([mime, b64, edge, quality]) => {
      const img = new Image();
      img.src = `data:${mime};base64,${b64}`;
      await img.decode();
      const k = Math.min(1, edge / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/webp", quality).split(",")[1]!;
    },
    [im.mime, Buffer.from(im.bytes).toString("base64"), edge, QUALITY] as const,
  );
  return { mime: "image/webp", bytes: new Uint8Array(Buffer.from(data, "base64")) };
}

async function main(): Promise<void> {
  const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
  const manifestPath = path("data/models.json");
  const old = existsSync(manifestPath) ? (JSON.parse(readFileSync(manifestPath, "utf8")) as ModelManifest) : null;
  if (process.argv.includes("--check")) {
    const problems = Object.values(old!.models).flatMap((e) =>
      verifyModel(e, readFileSync(path(`public/models/${e.file}`))),
    );
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log(`models: ${Object.keys(old!.models).length} ok`);
    return;
  }
  const only = process.argv
    .find((a) => a.startsWith("--only="))
    ?.slice(7)
    .split(",");
  mkdirSync(path(".cache/models/src"), { recursive: true });
  mkdirSync(path("public/models"), { recursive: true });
  const models: Record<string, ModelEntry> = { ...old?.models };
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const s of SOURCES) {
      if (only && !only.includes(s.file)) continue;
      const { bytes: src, retrieved } = await download(
        s,
        path(".cache/models/src"),
        process.argv.includes("--offline"),
      );
      const known = old?.models[s.file]?.source_sha256;
      if (known && old!.models[s.file]!.url === s.url && known !== sha(src))
        throw new Error(`${s.file}: the source changed (${sha(src)}, recorded ${known})`);
      const source = await readGlb(src);
      let parts = source.parts.filter((p) => !isDefaultCube(p) && !s.drop?.(p));
      if (s.cells) {
        const cells = parts.filter((p) => s.cells!.test(p.material));
        parts = [...parts.filter((p) => !s.cells!.test(p.material)), ...cellSheets(cells, 0.02 / s.metres)];
      }
      for (const p of parts) {
        const c = s.recolour?.[p.material];
        if (c) p.colour = p.colour.map((_, k) => c[k % 3]!);
      }
      let triangles = TRIANGLES;
      let edge = EDGE;
      for (;;) {
        const reduced = await reduce(parts, s.metres, triangles);
        const images = new Map<number, Image>();
        for (const m of reduced.meshes)
          if (m.image >= 0 && !images.has(m.image))
            images.set(m.image, await encode(page, source.images[m.image]!, edge));
        const out = writeGlb(reduced, images);
        if (out.length > MAX_BYTES) {
          const textures = [...images.values()].reduce((n, i) => n + i.bytes.length, 0);
          if (textures > MAX_BYTES / 2) edge /= 2;
          else triangles = Math.floor(Math.min(triangles, reduced.triangles) * 0.85);
          continue;
        }
        writeFileSync(path(`public/models/${s.file}.glb`), out);
        models[s.file] = {
          file: `${s.file}.glb`,
          ids: s.ids,
          bytes: out.length,
          sha256: sha(out),
          triangles: reduced.triangles,
          radius_m: Number(reduced.radiusM.toFixed(3)),
          size_m: reduced.sizeM.map((x) => Number(x.toFixed(3))) as Axis,
          primary: s.primary,
          secondary: s.secondary,
          credit: s.credit,
          ...(s.note ? { note: s.note } : {}),
          page: s.page,
          url: s.url,
          source_sha256: sha(src),
          retrieved,
        };
        console.log(
          `${s.file}: ${reduced.triangles} triangles, ${reduced.sizeM.map((x) => x.toFixed(2)).join(" x ")} m, ` +
            `${images.size} textures of ${edge}, ${out.length} bytes`,
        );
        break;
      }
    }
  } finally {
    await browser.close();
  }
  const manifest: ModelManifest = {
    licence:
      "NASA 3D Resources: free and without copyright; NASA media usage guidelines (https://www.nasa.gov/nasa-brand-center/images-and-media/)",
    models,
  };
  writeFileSync(manifestPath, stableStringify(manifest));
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
