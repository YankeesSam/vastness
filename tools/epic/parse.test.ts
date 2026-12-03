import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DonkiFile } from "../../src/core/spaceweather/types";
import {
  EPIC_CREDIT,
  fileName,
  imageUrl,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  MIN_IMAGE_BYTES,
  nearbyAvailable,
  nearestAvailable,
  parseAvailable,
  parseDay,
  pickShot,
  selectDates,
  SIZE,
  verifyImage,
  type EpicManifest,
} from "./parse";

const root = new URL("../../", import.meta.url);

// a trimmed api/natural/date/2024-05-10 response (two entries, fields the parser reads, read 2026-12-02)
const DAY = [
  {
    identifier: "20240510131026",
    image: "epic_1b_20240510131026",
    date: "2024-05-10 13:05:38",
    centroid_coordinates: { lat: 20.6, lon: -16.3 },
  },
  {
    identifier: "20240510002712",
    image: "epic_1b_20240510002712",
    date: "2024-05-10 00:22:24",
    centroid_coordinates: { lat: 20.471191, lon: 164.436035 },
  },
];

describe("EPIC full-disc Earth (T-119)", () => {
  it("VN-EXT-017: reads a day's images (UTC capture times) and takes the one nearest 12:00 UTC", () => {
    const s = parseDay(DAY);
    expect(s.map((x) => x.time)).toEqual(["2024-05-10T00:22:24Z", "2024-05-10T13:05:38Z"]);
    expect(s[0]).toEqual({
      image: "epic_1b_20240510002712",
      time: "2024-05-10T00:22:24Z",
      lat: 20.471191,
      lon: 164.436035,
    });
    expect(pickShot(s)!.image).toBe("epic_1b_20240510131026");
    expect(pickShot([])).toBeNull();
    expect(() => parseDay([{ image: "x", date: "2024-05-10 00:00:00" }])).toThrow(/bad entry/);
    expect(() => parseDay({})).toThrow(/not a list/);
    expect(imageUrl(s[0]!)).toBe(
      "https://epic.gsfc.nasa.gov/archive/natural/2024/05/10/jpg/epic_1b_20240510002712.jpg",
    );
    expect(fileName(s[0]!)).toBe("20240510002712.jpg");
    expect(parseAvailable([{ date: "2015-06-14" }, { date: "2015-06-13" }])).toEqual(["2015-06-13", "2015-06-14"]);
  });

  it("VN-EXT-017: monthly from EPIC's first day, plus Kp 8 storm days, each on the nearest day with images", () => {
    const available = ["2015-06-13", "2015-07-03", "2015-08-01", "2015-08-02", "2015-09-20", "2015-10-01"];
    expect(nearestAvailable(available, "2015-07-01")).toBe("2015-07-03");
    expect(nearestAvailable(available, "2015-09-01")).toBeNull(); // 19 days away
    // a listed day can still come back empty: the build tries the next nearest
    expect(nearbyAvailable(available, "2015-08-01")).toEqual(["2015-08-01", "2015-08-02"]);
    const donki = {
      storms: [
        { id: "a", start: "2015-08-02T10:00Z", kpMax: 8, kp: [], cmes: [] },
        { id: "b", start: "2015-10-01T03:00Z", kpMax: 6, kp: [], cmes: [] },
        { id: "c", start: "2015-08-01T03:00Z", kpMax: 9, kp: [], cmes: [] },
      ],
    } as unknown as Pick<DonkiFile, "storms">;
    expect(selectDates(donki, available, "2015-10-31")).toEqual([
      { date: "2015-06-13", why: "monthly series" },
      { date: "2015-07-03", why: "monthly series" },
      // a storm wins over the series entry on its day
      { date: "2015-08-01", why: "Kp 9 storm of 2015-08-01" },
      { date: "2015-08-02", why: "Kp 8 storm of 2015-08-02" },
      { date: "2015-10-01", why: "monthly series" },
    ]);
    expect(selectDates(donki, available, "2015-07-31").map((w) => w.date)).toEqual(["2015-06-13", "2015-07-03"]);
  });

  it("VN-EXT-017: an image is checked for hash, size and that it is a 512x512 JPEG", () => {
    const b = new Uint8Array(MIN_IMAGE_BYTES);
    b.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x02, 0x00]);
    const e = { image: "epic_1b_x", time: "", lat: 0, lon: 0, file: "x.jpg", why: "", sha256: "0", bytes: b.length };
    expect(verifyImage(e, b).join()).toMatch(/sha256/);
    expect(verifyImage(e, b).join()).not.toMatch(/512x512|outside/);
    expect(verifyImage(e, new Uint8Array(MIN_IMAGE_BYTES)).join()).toMatch(/not a JPEG/);
    const small = b.slice(0, 100);
    expect(verifyImage({ ...e, bytes: 100 }, small).join()).toMatch(/outside/);
  });

  it("VN-DOC-002, VN-EXT-017: every file in public/earth/epic is in data/epic.json, matches it, and fits the budget", () => {
    if (!existsSync(new URL("data/epic.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/epic.json", root), "utf8")) as EpicManifest;
    expect(readdirSync(new URL("public/earth/epic/", root)).sort()).toEqual(m.images.map((i) => i.file).sort());
    let total = 0;
    for (const e of m.images) {
      expect(verifyImage(e, new Uint8Array(readFileSync(new URL(`public/earth/epic/${e.file}`, root))))).toEqual([]);
      expect(e.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      total += e.bytes;
    }
    expect(m.images.map((i) => i.time)).toEqual(m.images.map((i) => i.time).sort());
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
    expect(m.size).toBe(SIZE);
    expect(m.credit).toBe(EPIC_CREDIT);
  });
});
