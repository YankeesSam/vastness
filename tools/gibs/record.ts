// T-233: records the F1 fixture for the black-share fallback: 2025-11-12 from VIIRS SNPP (an outage over the eastern
// half) and from VIIRS NOAA-20, each as the brightest channel of the image decoded at 256x128, from .cache/gibs (no
// network). Run once after `npm run gibs`:
//   node --experimental-strip-types --no-warnings tools/gibs/record.ts

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { PoliteClient } from "../net/polite.ts";
import { decodeSmall } from "./build.ts";
import { brightestChannel, NOAA20_LAYER, VIIRS_LAYER, wmsUrl } from "./parse.ts";

const path = (p: string): string => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const client = new PoliteClient({ cacheDir: path(".cache/gibs"), name: "GIBS", offline: true, budget: 0 });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [layer, name] of [
    [VIIRS_LAYER, "snpp"],
    [NOAA20_LAYER, "noaa20"],
  ] as const) {
    const res = await client.get(wmsUrl("2025-11-12", layer), {}, true);
    const rgba = await decodeSmall(page, new Uint8Array(Buffer.from(res.body, "base64")), 256, 128);
    writeFileSync(path(`testdata/gibs/20251112-${name}-256x128.gray`), brightestChannel(rgba));
  }
} finally {
  await browser.close();
}
