import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DonkiFile } from "../../src/core/spaceweather/types";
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
  MIN_IMAGE_BYTES,
  MODIS_LAYER,
  NOAA20_LAYER,
  selectDates,
  verifyImage,
  VIIRS_FROM,
  VIIRS_LAYER,
  WIDTH,
  wmsUrl,
  type EarthManifest,
} from "./parse";

const root = new URL("../../", import.meta.url);

describe("GIBS daily Earth selection (T-118)", () => {
  const donki = {
    storms: [
      { id: "g1", start: "2024-05-10T15:00Z", kpMax: 9, kp: [], cmes: [] },
      { id: "g2", start: "2024-06-01T00:00Z", kpMax: 6, kp: [], cmes: [] },
      { id: "g3", start: "2024-10-01T03:00Z", kpMax: 8, kp: [], cmes: [] },
    ],
  } as unknown as Pick<DonkiFile, "storms">;

  it("VN-EXT-016: the storm days of Kp 8 and more, and 1 April and 1 October each year from 2010", () => {
    const w = selectDates(donki, "2024-12-31");
    expect(w.find((x) => x.date === "2024-05-10")!.why).toBe("Kp 9 storm of 2024-05-10");
    expect(w.some((x) => x.why.includes("Kp 6"))).toBe(false);
    // a storm on a series day wins over the series entry
    expect(w.filter((x) => x.date === "2024-10-01")).toEqual([{ date: "2024-10-01", why: "Kp 8 storm of 2024-10-01" }]);
    expect(w[0]).toEqual({ date: "2010-04-01", why: "half-yearly series" });
    expect(w.at(-1)!.date).toBe("2024-10-01");
    expect(w.filter((x) => x.why === "half-yearly series")).toHaveLength(2 * 15 - 1);
    expect(w.map((x) => x.date)).toEqual([...w.map((x) => x.date)].sort());
    // the series stops at the end date
    expect(selectDates({ storms: [] }, "2011-09-30").map((x) => x.date)).toEqual([
      "2010-04-01",
      "2010-10-01",
      "2011-04-01",
    ]);
  });

  it("VN-EXT-016: VIIRS true colour from its first day, MODIS Terra before; a whole-globe WMS GetMap, 2048x1024 JPEG", () => {
    expect(layerFor(VIIRS_FROM)).toBe(VIIRS_LAYER);
    expect(layerFor("2015-11-23")).toBe(MODIS_LAYER);
    expect(VIIRS_LAYER).toBe("VIIRS_SNPP_CorrectedReflectance_TrueColor");
    expect(MODIS_LAYER).toBe("MODIS_Terra_CorrectedReflectance_TrueColor");
    const u = new URL(wmsUrl("2024-05-10"));
    expect(u.origin + u.pathname).toBe("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi");
    expect(u.searchParams.get("REQUEST")).toBe("GetMap");
    expect(u.searchParams.get("LAYERS")).toBe(VIIRS_LAYER);
    expect(u.searchParams.get("CRS")).toBe("EPSG:4326");
    // WMS 1.3.0 in EPSG:4326: latitude first
    expect(u.searchParams.get("BBOX")).toBe("-90,-180,90,180");
    expect(u.searchParams.get("WIDTH")).toBe(String(WIDTH));
    expect(u.searchParams.get("HEIGHT")).toBe(String(HEIGHT));
    expect(u.searchParams.get("FORMAT")).toBe("image/jpeg");
    expect(u.searchParams.get("TIME")).toBe("2024-05-10");
    expect(new URL(wmsUrl("2011-08-05")).searchParams.get("LAYERS")).toBe(MODIS_LAYER);
    expect(fileName("2024-05-10")).toBe("20240510.jpg");
    // the acknowledgement GIBS asks for (nasa-gibs.github.io/gibs-api-docs, read 2026-12-02)
    expect(GIBS_CREDIT).toContain("We acknowledge the use of imagery provided by services from NASA's Global Imagery");
  });

  it("VN-EXT-016: an image is checked for hash, size, dimensions and that it is not a blank day", () => {
    // a minimal JPEG header: SOI, then SOF0 with height 1024 and width 2048
    const b = new Uint8Array(MIN_IMAGE_BYTES);
    b.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x00, 0x08, 0x00]);
    const e = { file: "x.jpg", date: "2024-05-10", layer: VIIRS_LAYER, why: "", sha256: "0", bytes: b.length };
    expect(verifyImage(e, b).join()).toMatch(/sha256/);
    expect(verifyImage(e, b).join()).not.toMatch(/2048x1024|blank/);
    const small = b.slice(0, MIN_IMAGE_BYTES - 1);
    expect(verifyImage({ ...e, bytes: small.length }, small).join()).toMatch(/blank/);
    expect(verifyImage(e, new Uint8Array(MIN_IMAGE_BYTES)).join()).toMatch(/not a JPEG/);
  });

  it("VN-DOC-002, VN-EXT-016: every file in public/earth/gibs is in data/gibs.json, matches it, and fits the budget", () => {
    if (!existsSync(new URL("data/gibs.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/gibs.json", root), "utf8")) as EarthManifest;
    expect(readdirSync(new URL("public/earth/gibs/", root)).sort()).toEqual(m.images.map((i) => i.file).sort());
    let total = 0;
    for (const e of m.images) {
      const b = new Uint8Array(readFileSync(new URL(`public/earth/gibs/${e.file}`, root)));
      expect(verifyImage(e, b)).toEqual([]);
      expect(e.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      // the usual layer, or NOAA-20 where the SNPP day was mostly black (T-233)
      expect([layerFor(e.date), fallbackLayer(e.date, layerFor(e.date))]).toContain(e.layer);
      total += e.bytes;
    }
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
    expect(m.credit).toBe(GIBS_CREDIT);
  });

  it("VN-EXT-016: a mostly black SNPP day falls back to NOAA-20, measured on the recorded 2025-11-12 tiles (F1, D-019)", () => {
    const tile = (n: string): Uint8Array =>
      new Uint8Array(readFileSync(new URL(`testdata/gibs/20251112-${n}-256x128.gray`, root)));
    const snpp = blackFraction(tile("snpp"));
    const noaa20 = blackFraction(tile("noaa20"));
    // SNPP has data over only the western half that day; NOAA-20 the whole globe bar the polar night
    expect(snpp).toBeGreaterThan(0.6);
    expect(snpp).toBeGreaterThan(MAX_BLACK_FRACTION);
    expect(noaa20).toBeLessThan(0.2);
    // the eastern half (0..180 E, columns 128..255) is the black part in SNPP
    const east = tile("snpp").filter((_, i) => i % 256 >= 128);
    expect(blackFraction(east)).toBeGreaterThan(0.9);
    expect(fallbackLayer("2025-11-12", VIIRS_LAYER)).toBe(NOAA20_LAYER);
    const kept = chooseImage([
      { layer: VIIRS_LAYER, black: snpp },
      { layer: NOAA20_LAYER, black: noaa20 },
    ]);
    expect(kept.layer).toBe(NOAA20_LAYER);
  });

  it("VN-EXT-016: the fallback rules: NOAA-20 only after SNPP from 2018, the first good image wins, else the least black", () => {
    expect(fallbackLayer("2017-12-31", VIIRS_LAYER)).toBeNull();
    expect(fallbackLayer("2024-01-01", NOAA20_LAYER)).toBeNull();
    expect(fallbackLayer("2012-01-01", MODIS_LAYER)).toBeNull();
    expect(chooseImage([{ black: 0.1 }, { black: 0.05 }])).toEqual({ black: 0.1 });
    expect(chooseImage([{ black: 0.7 }, { black: 0.5 }])).toEqual({ black: 0.5 });
    const first = { black: 0.5 };
    expect(chooseImage([first, { black: 0.5 }, { black: 0.9 }])).toBe(first);
    expect(Array.from(brightestChannel(new Uint8Array([1, 200, 3, 255, 0, 0, 9, 0])))).toEqual([200, 9]);
    expect(blackFraction(new Uint8Array([0, 10, 11, 255]))).toBe(0.5);
  });
});
