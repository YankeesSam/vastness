import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { DonkiFile } from "../../src/core/spaceweather/types";
import {
  backDates,
  backUsable,
  closestUrl,
  HALF_SYNODIC_DAYS,
  MAX_BACK_OFFSET_DAYS,
  fileName,
  IMAGE_SCALE,
  MAX_IMAGE_BYTES,
  MAX_TOTAL_BYTES,
  pngSize,
  readClosest,
  screenshotUrl,
  selectDates,
  SIZE_PX,
  verifyImage,
  type SunManifest,
} from "./select";

const root = new URL("../../", import.meta.url);

describe("Helioviewer selection (T-104)", () => {
  const donki = {
    cmes: [
      { id: "2024-05-08T05:36:00-CME-001", start: "2024-05-08T05:36Z" },
      { id: "2024-05-09T09:24:00-CME-001", start: "2024-05-09T09:24Z" },
    ],
    storms: [
      {
        id: "g1",
        start: "2024-05-10T15:00Z",
        kpMax: 9,
        kp: [],
        cmes: ["2024-05-08T05:36:00-CME-001", "2024-05-09T09:24:00-CME-001"],
      },
      { id: "g2", start: "2024-06-01T00:00Z", kpMax: 6, kp: [], cmes: [] },
      { id: "g3", start: "2024-07-01T03:00Z", kpMax: 8, kp: [], cmes: [] },
    ],
  } as unknown as DonkiFile;

  it("VN-EXT-009: storms of Kp 8 and more at their latest linked eruption, and a quarterly series", () => {
    const w = selectDates(donki, "2024-12-31");
    expect(w.find((x) => x.date === "2024-05-09T09:24Z")!.why).toMatch(/Kp 9 storm of 2024-05-10/);
    expect(w.some((x) => x.why.includes("Kp 6"))).toBe(false);
    // a storm on a quarter day wins over the series image
    expect(w.filter((x) => x.date.startsWith("2024-07-01"))).toEqual([
      { date: "2024-07-01T03:00Z", why: "eruption before the Kp 8 storm of 2024-07-01" },
    ]);
    expect(w[0]!.date).toBe("2010-07-01T00:00Z");
    expect(w.at(-1)!.date).toBe("2024-10-01T00:00Z");
    expect(w.map((x) => x.date)).toEqual([...w.map((x) => x.date)].sort());
  });

  it("VN-EXT-009: requests SDO AIA 171 at 256 px without a watermark; reads the image time and disk size", () => {
    const u = new URL(screenshotUrl("2024-05-09T09:24Z"));
    expect(u.searchParams.get("date")).toBe("2024-05-09T09:24:00Z");
    expect(u.searchParams.get("layers")).toBe("[SDO,AIA,AIA,171,1,100]");
    expect(u.searchParams.get("watermark")).toBe("false");
    expect(u.searchParams.get("width")).toBe(String(SIZE_PX));
    expect(closestUrl("2024-05-09T09:24Z")).toContain("sourceId=10");
    // Helioviewer's answer for 2024-05-10T12:00 (recorded 2026-11-28)
    const c = readClosest(
      '{"id":"156611963","date":"2024-05-10 12:00:09","name":"AIA 171","scale":0.6059792067733836,"rsun":1583.6266}',
    );
    expect(c.imageDate).toBe("2024-05-10T12:00:09Z");
    // 1583.6 px x 0.606 arcsec = 959.6 arcsec, at 9.6 arcsec per px over a 128 px half-width
    expect(c.diskFraction).toBeCloseTo(0.781, 3);
    expect(fileName("2024-05-09T09:24Z")).toBe("20240509-0924.png");
  });

  it("VN-DOC-002, VN-PRF-004: every file in public/sun is in data/sun.json, matches it, and fits the budget", () => {
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    const fronts = [...m.images, ...(m.visible ?? [])];
    const all = [...fronts, ...fronts.flatMap((i) => (i.back ? [i.back] : []))];
    // two fronts in one archive gap can share a companion (T-203): files listed once
    expect(readdirSync(new URL("public/sun/", root)).sort()).toEqual([...new Set(all.map((i) => i.file))].sort());
    let total = 0;
    for (const e of all) {
      const b = new Uint8Array(readFileSync(new URL(`public/sun/${e.file}`, root)));
      expect(verifyImage(e, b)).toEqual([]);
      expect(pngSize(b)).toEqual({ width: SIZE_PX, height: SIZE_PX });
      expect(e.bytes).toBeLessThanOrEqual(MAX_IMAGE_BYTES);
      total += e.bytes;
    }
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
    expect(m.credit).toContain("Courtesy of NASA/SDO and the AIA, EVE, and HMI science teams");
  });

  it("VN-EXT-033: the visible-light view: SDO/HMI continuum, its own source and file names", () => {
    const u = new URL(screenshotUrl("2024-05-09T09:24Z", "visible"));
    expect(u.searchParams.get("layers")).toBe("[SDO,HMI,HMI,continuum,1,100]");
    expect(u.searchParams.get("imageScale")).toBe(String(IMAGE_SCALE));
    expect(closestUrl("2024-05-09T09:24Z", "visible")).toContain("sourceId=18");
    expect(fileName("2024-05-09T09:24Z", "visible")).toBe("hmi-20240509-0924.png");
    // Helioviewer's answer for HMI Int at 2024-05-09T09:24 (recorded 2026-12-04)
    const c = readClosest(
      '{"id":"156576604","date":"2024-05-09 09:23:50","name":"HMI Int","scale":0.6058876011884065,"rsun":1583.8647269191927}',
    );
    expect(c.imageDate).toBe("2024-05-09T09:23:50Z");
    expect(c.diskFraction).toBeCloseTo(0.781, 3);
  });

  it("VN-EXT-033: data/sun.json has a visible-light image for every EUV date", () => {
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    expect(m.visible?.map((i) => i.requested)).toEqual(m.images.map((i) => i.requested));
    expect(m.visibleLayer).toContain("HMI");
  });
});

describe("far-side companions (T-203, D-033)", () => {
  it("VN-EXT-009: the far side is imaged half a synodic rotation later, else earlier; never past the archive", () => {
    expect(HALF_SYNODIC_DAYS).toBeCloseTo(27.2753 / 2, 4);
    expect(backDates("2024-05-10T12:00Z", "2026-11-27")).toEqual(["2024-05-24T03:18Z", "2024-04-26T20:42Z"]);
    expect(backDates("2026-11-20T00:00Z", "2026-11-27")).toEqual(["2026-11-06T08:42Z"]);
    expect(fileName("2024-05-24T03:18Z", "visible")).toBe("hmi-20240524-0318.png");
  });

  it("VN-EXT-009: a companion Helioviewer serves from days away (an archive gap) is not used", () => {
    expect(MAX_BACK_OFFSET_DAYS).toBe(1);
    expect(backUsable("2024-05-24T03:18Z", "2024-05-24T03:18:09Z")).toBe(true);
    expect(backUsable("2024-05-24T03:18Z", "2024-05-25T02:00:00Z")).toBe(true);
    // recorded: HMI's nearest frame to 2010-07-14T15:18 is of 2010-12-06
    expect(backUsable("2010-07-14T15:18Z", "2010-12-06T06:53:41Z")).toBe(false);
  });

  it("VN-EXT-009: data/sun.json pairs nearly every image with a usable far-side companion, each with its own file", () => {
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    const fronts = [...m.images, ...(m.visible ?? [])];
    const paired = fronts.filter((i) => i.back);
    expect(paired.length).toBeGreaterThanOrEqual(0.9 * fronts.length);
    for (const i of paired) {
      // timed from the front's own frame, which an archive gap can put days from its date
      expect(backDates(i.imageDate, m.archiveEnd!)).toContain(i.back!.requested);
      expect(backUsable(i.back!.requested, i.back!.imageDate), i.back!.file).toBe(true);
    }
    // a companion never overwrites a front; two fronts in one archive gap (HMI 2010-07 and 2010-10 both resolve to
    // the frame of 2010-12-06) may share one companion, the same entry
    const frontFiles = new Set(fronts.map((i) => i.file));
    expect(frontFiles.size).toBe(fronts.length);
    const backs = new Map<string, string>();
    for (const i of paired) {
      expect(frontFiles.has(i.back!.file), i.back!.file).toBe(false);
      const json = JSON.stringify(i.back);
      expect(backs.get(i.back!.file) ?? json).toBe(json);
      backs.set(i.back!.file, json);
    }
  });
});
