import { describe, expect, it } from "vitest";
import {
  colourMaps,
  coverage,
  fillUnimaged,
  trimFringes,
  outputSize,
  parseReadme,
  readRgbTiff,
  reproject,
  type Layout,
} from "./opal.ts";

interface TiffOptions {
  /** Bytes left off the end. */
  cut?: number;
  /** Bands one after another (planar configuration 2). */
  planar?: boolean;
  /** RGB with an alpha band. */
  alpha?: boolean;
  /** A palette image: `samples` are indices into `palette` (256 RGB entries, 16-bit). */
  palette?: number[];
}

/** A minimal little-endian uncompressed TIFF, one strip per band. */
function tiff(width: number, height: number, samples: Uint8Array, o: TiffOptions = {}): Uint8Array {
  const spp = o.palette ? 1 : o.alpha ? 4 : 3;
  const n = width * height;
  if (o.planar) {
    const p = new Uint8Array(samples.length);
    for (let i = 0; i < n; i++) for (let c = 0; c < spp; c++) p[c * n + i] = samples[spp * i + c]!;
    samples = p;
  }
  const strips = o.planar ? spp : 1;
  const tags: [number, number, number, number][] = [
    [256, 3, 1, width],
    [257, 3, 1, height],
    [258, 3, 1, 8],
    [259, 3, 1, 1],
    [262, 3, 1, o.palette ? 3 : 2],
    [273, 4, strips, 0],
    [277, 3, 1, spp],
    [278, 3, 1, height],
    [279, 4, 1, samples.length],
    [284, 3, 1, o.planar ? 2 : 1],
    ...(o.palette ? [[320, 3, 768, 0] as [number, number, number, number]] : []),
  ];
  const ifd = 8;
  const offsetsAt = ifd + 2 + 12 * tags.length + 4;
  const paletteAt = offsetsAt + 4 * strips;
  const dataAt = paletteAt + (o.palette ? 2 * 768 : 0);
  const buf = new Uint8Array(dataAt + samples.length - (o.cut ?? 0));
  const dv = new DataView(buf.buffer);
  dv.setUint16(0, 0x4949);
  dv.setUint16(2, 42, true);
  dv.setUint32(4, ifd, true);
  dv.setUint16(ifd, tags.length, true);
  tags.forEach(([tag, type, count, value], i) => {
    const at = ifd + 2 + 12 * i;
    dv.setUint16(at, tag, true);
    dv.setUint16(at + 2, type, true);
    dv.setUint32(at + 4, count, true);
    if (tag === 273 && strips > 1) {
      dv.setUint32(at + 8, offsetsAt, true);
      for (let c = 0; c < strips; c++) dv.setUint32(offsetsAt + 4 * c, dataAt + c * n, true);
    } else if (tag === 273) dv.setUint32(at + 8, dataAt, true);
    else if (tag === 320) {
      dv.setUint32(at + 8, paletteAt, true);
      o.palette!.forEach((v, k) => dv.setUint16(paletteAt + 2 * k, v, true));
    } else if (type === 3) dv.setUint16(at + 8, value, true);
    else dv.setUint32(at + 8, value, true);
  });
  buf.set(samples.subarray(0, samples.length - (o.cut ?? 0)), dataAt);
  return buf;
}

// Sentences from the OPAL readmes at https://archive.stsci.edu/hlsps/opal (retrieved 2026-12-19).
const JUPITER_2015 =
  "Jupiter data were acquired with WFC3/UVIS on Jan. 19, 2015 between 02:00 and 23:40 UT.\n\nImages were navigated using an ellipsoid limb fitting technique with equatorial and polar radii of 71492 and 66854 km, respectively. Each map was generated at the sub-earth longitude +/-39.9 at 10 pixels/deg resolution, between -79.8 and +79.8 deg planetographic latitude.  Maps were mosaicked to cover 360 deg of longitude (left edge = 360 System III W. longitude, decreasing to the right)";
const URANUS_2024 =
  "Uranus data were acquired with WFC3/UVIS between Nov. 09, 2024 07:01 UT and Nov. 10, 2024 20:00 UT\n\nImages were navigated using an ellipsoid limb fitting technique with equatorial and polar radii of 25559 and 24973 km, respectively. Each map was generated at the sub-earth longitude +/-90 at 2 pixels/deg resolution, between -90 and +90 deg planetographic latitude; this oversamples the data.  Maps were mosaicked to cover 360 deg of longitude (right edge = 0 deg E. longitude, increasing to the left)";
const URANUS_2014 =
  "Uranus data were acquired with WFC3/UVIS between Nov. 8, 2014 10:22 UT and Nov. 9 equatorial and polar radii of 25559 and 24973 km, between -90 and +90 deg planetographic latitude (left edge = 0 deg E. longitude, increasing to the right)";
const NEPTUNE_2015 =
  "Neptune data were acquired with WFC3/UVIS between Sept. 18, 2015 07:15 UT and Sept. 19 equatorial and polar radii of 24764 and 24341 km, between -90 and +90 deg planetographic latitude (left edge = 180 deg W. longitude, decreasing to the right)";

describe("OPAL maps (VN-EXT-037)", () => {
  it("VN-EXT-037: picks the colour full-size global maps from the MAST listing", () => {
    const maps = colourMaps([
      "cycle22/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2015a_f395n-f502n-f631n_v1_globalmap.tif",
      "cycle22/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2015a_f395n-f502n-f631n_v1_globalmap-medium.tif",
      "cycle22/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2015a_f631n_v1_globalmap.tif",
      "cycle31/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2024d_f395n-f467m-f658n_v1_globalmap.tif",
      "cycle22/jupiter/hlsp_opal_hst_wfc3-uvis_jupiter-2015a_f395n-f502n-f631n_v1_globalmap.fits",
      "cycle33/uranus/hlsp_opal_hst_wfc3-uvis_uranus-2025b_f657n-f547m-f467m_v1_globalmap.tif",
      "cycle33/uranus/hlsp_opal_hst_wfc3-uvis_uranus-2025a_f657n-f547m-f467m_v1_globalmap.tif",
    ]);
    expect(maps.map((m) => `${m.planet} ${m.rotation}`)).toEqual(["jupiter 2015a", "uranus 2025a", "uranus 2025b"]);
  });

  it("VN-EXT-037: reads date, radii and longitude layout from each readme's own wording", () => {
    expect(parseReadme(JUPITER_2015)).toEqual({ date: "2015-01-19", left: 0, step: 1, a: 71492, b: 66854 });
    expect(parseReadme(URANUS_2024)).toEqual({ date: "2024-11-09", left: 0, step: -1, a: 25559, b: 24973 });
    expect(parseReadme(URANUS_2014)).toMatchObject({ date: "2014-11-08", left: 0, step: 1 });
    expect(parseReadme(NEPTUNE_2015)).toMatchObject({ date: "2015-09-18", left: 180, step: 1 });
    expect(() => parseReadme(JUPITER_2015.replace("decreasing to the right", "somehow"))).toThrow(/longitude/);
  });

  it("VN-EXT-037: reads an uncompressed RGB TIFF and refuses one cut short", () => {
    const rgb = Uint8Array.from({ length: 4 * 2 * 3 }, (_, i) => i);
    const r = readRgbTiff(tiff(4, 2, rgb));
    expect([r.width, r.height]).toEqual([4, 2]);
    expect([...r.data]).toEqual([...rgb]);
    expect(() => readRgbTiff(tiff(4, 2, rgb, { cut: 5 }))).toThrow(/cut short/);
    // most OPAL maps hold the bands one after another (planar configuration 2)
    expect([...readRgbTiff(tiff(4, 2, rgb, { planar: true })).data]).toEqual([...rgb]);
    // Jupiter 2020 carries an alpha band; Uranus 2014 is a palette image
    const rgba = Uint8Array.from({ length: 4 * 2 * 4 }, (_, i) => (i % 4 === 3 ? 255 : i));
    const noAlpha = rgba.filter((_, i) => i % 4 !== 3);
    expect([...readRgbTiff(tiff(4, 2, rgba, { alpha: true, planar: true })).data]).toEqual([...noAlpha]);
    const palette = Array.from({ length: 768 }, (_, k) => (((k % 256) * (1 + Math.floor(k / 256))) % 256) << 8);
    const indices = Uint8Array.from([0, 1, 2, 3, 10, 20, 30, 40]);
    const expected = [...indices].flatMap((v) => [v, (2 * v) % 256, (3 * v) % 256]);
    expect([...readRgbTiff(tiff(4, 2, indices, { palette })).data]).toEqual(expected);
    expect(() => readRgbTiff(tiff(4, 2, rgb).map((v, i) => (i === 0 ? 0x4d : v)))).toThrow(/not a TIFF/);
  });

  /** A 721 x 361 point map, black but for one white point at (east longitude, planetographic latitude). */
  function marked(l: Layout, lonE: number, latG: number): { width: number; height: number; data: Uint8Array } {
    const data = new Uint8Array(721 * 361 * 3);
    const x = Math.round(((((lonE - l.left) * l.step) % 360) + 360) % 360) * 2;
    const y = Math.round((90 - latG) * 2);
    data.fill(255, 3 * (y * 721 + x), 3 * (y * 721 + x) + 3);
    return { width: 721, height: 361, data };
  }

  /** The brightest pixel of an RGB map as (east longitude, latitude) of its centre. */
  function brightest(rgb: Uint8Array, w: number, h: number): [number, number] {
    let best = -1;
    let at = 0;
    for (let i = 0; i < w * h; i++)
      if (rgb[3 * i]! > best) {
        best = rgb[3 * i]!;
        at = i;
      }
    return [-180 + (((at % w) + 0.5) / w) * 360, 90 - ((Math.floor(at / w) + 0.5) / h) * 180];
  }

  it("VN-EXT-037: places a feature at its east longitude whichever way the source runs, planetographic to planetocentric", () => {
    const sphere = { date: "2020-01-01", a: 1, b: 1 };
    for (const l of [
      { ...sphere, left: 0, step: 1 as const },
      { ...sphere, left: 180, step: 1 as const },
      { ...sphere, left: 0, step: -1 as const },
    ]) {
      const [lon, lat] = brightest(reproject(marked(l, 100, 30), l, 360, 180), 360, 180);
      expect(Math.abs(lon - 100)).toBeLessThan(1.1);
      expect(Math.abs(lat - 30)).toBeLessThan(1.1);
    }
    // Jupiter's radii: planetographic 45 is planetocentric atan(tan 45 (b/a)^2) = 41.2
    const jup = { date: "2015-01-19", left: 0, step: 1 as const, a: 71492, b: 66854 };
    const [, lat] = brightest(reproject(marked(jup, -60, 45), jup, 720, 360), 720, 360);
    expect(Math.abs(lat - 41.17)).toBeLessThan(0.6);
  });

  it("VN-EXT-037: trims the misregistered colour fringe along the imaged edge, keeps features away from it", () => {
    // 360 x 180: imaged north of row 100 in a pale cyan, a red spot far from the edge, saturated stripes next to it
    const w = 360;
    const h = 180;
    const rgb = new Uint8Array(3 * w * h);
    const set = (i: number, j: number, c: [number, number, number]): void => rgb.set(c, 3 * (j * w + i));
    for (let j = 0; j < 100; j++) for (let i = 0; i < w; i++) set(i, j, [120, 200, 190]);
    for (let j = 40; j < 44; j++) for (let i = 100; i < 106; i++) set(i, j, [200, 60, 40]);
    for (let j = 92; j < 100; j++) for (let i = 0; i < w; i += 3) set(i, j, [20, 30, 220]);
    const removed = trimFringes(rgb, w, h);
    expect(removed).toBe(8 * 120);
    for (let j = 92; j < 100; j++) expect([...rgb.subarray(3 * (j * w), 3 * (j * w) + 3)]).toEqual([0, 0, 0]);
    expect([...rgb.subarray(3 * (41 * w + 102), 3 * (41 * w + 102) + 3)]).toEqual([200, 60, 40]);
    expect([...rgb.subarray(3 * (95 * w + 1), 3 * (95 * w + 1) + 3)]).toEqual([120, 200, 190]);
  });

  it("VN-SCN-009, VN-EXT-037: fills what OPAL did not image from the base map, tinted to OPAL's median, over a feathered edge (D-045)", () => {
    // 360 x 180, a degree a pixel: imaged south of row 60 (30 N) in pale cyan; the base map deep blue with a bright band
    const w = 360;
    const h = 180;
    const rgb = new Uint8Array(3 * w * h);
    const base = new Uint8Array(3 * w * h);
    const px = (a: Uint8Array, i: number, j: number): number[] => [...a.subarray(3 * (j * w + i), 3 * (j * w + i) + 3)];
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        if (j >= 60) rgb.set([120, 200, 190], 3 * (j * w + i));
        base.set(j === 20 ? [50, 90, 210] : [40, 80, 200], 3 * (j * w + i));
      }
    // a lone speck in the unimaged part, and a small hole left by trimFringes far inside the imaged part
    rgb.set([120, 30, 30], 3 * (40 * w + 200));
    rgb.fill(0, 3 * (120 * w + 90), 3 * (120 * w + 92));
    for (let j = 110; j < 130; j++)
      for (let i = 80; i < 100; i++) if (px(rgb, i, j)[0]) rgb.set([240, 220, 150], 3 * (j * w + i));
    const before = Uint8Array.from(rgb);
    fillUnimaged(rgb, base, w, h, 10);
    // the base map's median colour becomes OPAL's, its features stay
    expect(px(rgb, 10, 30)).toEqual([120, 200, 190]);
    expect(px(rgb, 10, 20)).toEqual([130, 210, 200]);
    // the speck fades into the fill
    expect(Math.abs(px(rgb, 200, 40)[1]! - 200)).toBeLessThan(20);
    // the small hole is filled from the OPAL pixels around it (not the base map), and only it: everything further than the feather from the edge stays
    expect(px(rgb, 90, 120)).toEqual([240, 220, 150]);
    before.set([240, 220, 150, 240, 220, 150], 3 * (120 * w + 90));
    expect(rgb.subarray(3 * 71 * w)).toEqual(before.subarray(3 * 71 * w));

    // where the fill differs from the map, no step along a meridian or across the 180 degree seam is a jump
    const map = Uint8Array.from(before);
    for (let j = 60; j < 75; j++) for (let i = 0; i < w; i++) map.set([200, 200, 190], 3 * (j * w + i));
    fillUnimaged(map, base, w, h, 10);
    for (const i of [0, 90, 359]) {
      expect(px(map, i, 50)[0]).toBe(120);
      expect(px(map, i, 71)[0]).toBe(200);
      for (let j = 50; j < 72; j++) expect(Math.abs(px(map, i, j + 1)[0]! - px(map, i, j)[0]!)).toBeLessThan(15);
    }
  });

  it("VN-EXT-037: the feather is measured on the sphere and across the 180 degree meridian (D-045)", () => {
    // unimaged: longitude columns 0..19; the edge at column 359 is as near as the one at column 20
    const w = 360;
    const h = 180;
    const rgb = new Uint8Array(3 * w * h);
    const base = new Uint8Array(3 * w * h).fill(100);
    for (let j = 0; j < h; j++)
      for (let i = 20; i < w; i++) rgb.set(j < 80 ? [200, 200, 200] : [100, 100, 100], 3 * (j * w + i));
    fillUnimaged(rgb, base, w, h, 10);
    const at = (i: number, j: number): number => rgb[3 * (j * w + i)]!;
    for (const d of [1, 4, 8]) expect(at(19 + d, 60)).toBe(at(360 - d, 60));
    // at 60 N a degree of longitude is half a degree: 15 columns in is still in the feather, at 14 N it is not
    expect(at(19 + 15, 29)).not.toBe(200);
    expect(at(19 + 15, 75)).toBe(200);
  });

  it("VN-EXT-037: measures how much of a map is imaged, and sizes the output from the source", () => {
    expect(coverage(Uint8Array.from([0, 0, 0, 200, 150, 100, 1, 1, 1, 9, 9, 9]))).toBe(0.5);
    expect(outputSize({ width: 3600 })).toEqual([2048, 1024]);
    expect(outputSize({ width: 721 })).toEqual([1024, 512]);
  });
});
