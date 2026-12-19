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
  frontUsable,
  jp2HeaderUrl,
  MAX_FRONT_OFFSET_DAYS,
  readObserver,
  stereoUsable,
  STEREO_TO,
  wantsStereo,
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
    const all = [...fronts, ...fronts.flatMap((i) => [...(i.back ? [i.back] : []), ...(i.stereo ?? [])])];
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

  it("VN-EXT-033: data/sun.json has a visible-light image for every EUV date the HMI archive covers", () => {
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    const euv = new Set(m.images.map((i) => i.requested));
    for (const v of m.visible!) expect(euv.has(v.requested), v.file).toBe(true);
    expect(m.visible!.length).toBeGreaterThanOrEqual(m.images.length - 4);
    expect(m.visibleLayer).toContain("HMI");
  });

  it("VN-EXT-035: an image is kept only when its frame is near the date asked for (no 2010-07-01 that is really 2010-12-06)", () => {
    expect(MAX_FRONT_OFFSET_DAYS).toBe(2);
    // recorded: HMI's nearest frame to 2010-07-01 and to 2010-10-01 is of 2010-12-06 (Helioviewer's archive gap)
    expect(frontUsable("2010-07-01T00:00Z", "2010-12-06T06:53:41Z")).toBe(false);
    expect(frontUsable("2010-10-01T00:00Z", "2010-12-06T06:53:41Z")).toBe(false);
    expect(frontUsable("2012-04-01T00:00Z", "2012-03-30T17:13:18Z")).toBe(true);
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    for (const i of [...m.images, ...m.visible!]) expect(frontUsable(i.requested, i.imageDate), i.file).toBe(true);
    expect(m.visible!.some((i) => i.file === "hmi-20100701-0000.png")).toBe(false);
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

describe("STEREO far side (T-264, VN-EXT-035)", () => {
  it("VN-EXT-035: picks STEREO-A and STEREO-B EUVI 171 for 2012, not for 2010 or after STEREO-B's last frame", () => {
    expect(wantsStereo("euv", "2012-01-01T00:00:12Z")).toBe(true);
    expect(wantsStereo("euv", "2011-01-01T00:00:00Z")).toBe(true);
    expect(wantsStereo("euv", "2010-12-31T23:59:48Z")).toBe(false);
    expect(wantsStereo("euv", `${STEREO_TO}T00:00:00Z`)).toBe(true);
    expect(wantsStereo("euv", "2014-10-01T00:00:00Z")).toBe(false);
    // EUVI sees no visible light: HMI keeps its half-rotation companion
    expect(wantsStereo("visible", "2012-01-01T00:00:12Z")).toBe(false);
    const a = new URL(screenshotUrl("2012-01-01T00:00:12Z", "stereoA"));
    expect(a.searchParams.get("layers")).toBe("[STEREO_A,SECCHI,EUVI,171,1,100]");
    expect(new URL(screenshotUrl("2012-01-01T00:00:12Z", "stereoB")).searchParams.get("layers")).toBe(
      "[STEREO_B,SECCHI,EUVI,171,1,100]",
    );
    expect(closestUrl("2012-01-01T00:00:12Z", "stereoA")).toContain("sourceId=20");
    expect(closestUrl("2012-01-01T00:00:12Z", "stereoB")).toContain("sourceId=24");
    expect(fileName("2012-01-01T00:00:12Z", "stereoA")).toBe("euvia-20120101-0000.png");
    expect(fileName("2012-01-01T00:00:12Z", "stereoB")).toBe("euvib-20120101-0000.png");
    expect(jp2HeaderUrl("120387113")).toBe("https://api.helioviewer.org/v2/getJP2Header/?id=120387113");
  });

  it("VN-EXT-035: reads the frame id, its normalised disc and the spacecraft's place from Helioviewer", () => {
    // recorded 2026-12-19: getClosestImage for EUVI-A 171 at 2012-01-01T00:00:12Z (Helioviewer scales STEREO to 1 au)
    const c = readClosest(
      '{"id":"120387113","date":"2012-01-01 00:14:00","name":"EUVI-A 171","scale":1.5287620884960897,"scaleCorrection":1.0386011086669233,"rsun":627.7261891966748,"dsun":144037850000}',
    );
    expect(c.id).toBe("120387113");
    expect(c.imageDate).toBe("2012-01-01T00:14:00Z");
    expect(c.diskFraction).toBeCloseTo(0.781, 3);
    // recorded 2026-12-19: getJP2Header for that frame (FITS keywords as XML elements)
    const o = readObserver(
      "<meta><fits><DATE_OBS>2012-01-01T00:14:00.005</DATE_OBS><CRLN_OBS>225.08648</CRLN_OBS><DSUN_OBS>1.4403785e+11</DSUN_OBS><HGLN_OBS>107.50273</HGLN_OBS><HGLT_OBS>-5.4708906</HGLT_OBS></fits></meta>",
    );
    expect(o).toEqual({ lon: 107.50273, lat: -5.4708906 });
    expect(() => readObserver("<meta></meta>")).toThrow(/HGLN_OBS/);
    // the same moment: within two hours of the SDO frame
    expect(stereoUsable("2012-01-01T00:00:12Z", "2012-01-01T00:14:00Z")).toBe(true);
    expect(stereoUsable("2012-01-01T00:00:12Z", "2012-01-01T03:00:00Z")).toBe(false);
  });

  it("VN-EXT-035: data/sun.json shows the far side of 2011-2014 from STEREO-A and STEREO-B", () => {
    if (!existsSync(new URL("data/sun.json", root))) return;
    const m = JSON.parse(readFileSync(new URL("data/sun.json", root), "utf8")) as SunManifest;
    const want = m.images.filter((i) => wantsStereo("euv", i.imageDate));
    expect(want.length).toBeGreaterThanOrEqual(15);
    const withStereo = want.filter((i) => i.stereo);
    // Helioviewer has no STEREO frames for the first days of 2013 and 2014 (nearest 2013-01-05, at 2026-12-19): those
    // two keep their half-rotation companion
    expect(withStereo.length).toBeGreaterThanOrEqual(want.length - 2);
    for (const i of want.filter((x) => !x.stereo)) expect(i.back, i.file).toBeDefined();
    for (const i of withStereo) {
      expect(i.back, i.file).toBeUndefined();
      expect(i.stereo!.map((s) => s.craft)).toEqual(["A", "B"]);
      for (const s of i.stereo!) {
        expect(stereoUsable(i.imageDate, s.imageDate), s.file).toBe(true);
        // STEREO-A ahead of Earth, STEREO-B behind, 2011-2014 both 85..180 degrees away
        const lon = s.craft === "A" ? s.observerLon : -s.observerLon;
        expect(lon, s.file).toBeGreaterThan(85);
        expect(lon, s.file).toBeLessThanOrEqual(180);
        expect(Math.abs(s.observerLat)).toBeLessThan(8);
      }
    }
    expect(m.images.filter((i) => i.stereo).every((i) => wantsStereo("euv", i.imageDate))).toBe(true);
    expect(m.visible!.some((i) => i.stereo)).toBe(false);
  });
});
