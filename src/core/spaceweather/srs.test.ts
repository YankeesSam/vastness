import { describe, expect, it } from "vitest";
import { tdbFromIso } from "./cme";
import {
  dayAt,
  heliographicToImage,
  hmiNear,
  indexDays,
  rasterDisc,
  regionSpots,
  reportAt,
  spotRadius,
  sunB0,
  type Spot,
} from "./srs";
import type { SrsDay } from "./types";

const DEG = Math.PI / 180;

describe("T-162: the Sun from the solar region summaries (VN-EXT-033)", () => {
  it("VN-EXT-033: B0 agrees with Meeus's worked example (1992 Oct 13.0 TD: B0 = +5.99 deg) and its yearly extremes", () => {
    // Meeus, Astronomical Algorithms (2nd ed.), example 29.a, JDE 2448908.5
    const t = (2448908.5 - 2451545.0) * 86400;
    expect(sunB0(t) / DEG).toBeCloseTo(5.99, 1);
    expect(Math.abs(sunB0(t) / DEG - 5.99)).toBeLessThan(0.01);
    // the Sun's equator is inclined 7.25 deg to the ecliptic: B0 peaks near +7.25 in early September, -7.25 in early March
    expect(sunB0(tdbFromIso("2024-09-08T00:00:00Z")) / DEG).toBeCloseTo(7.25, 1);
    expect(sunB0(tdbFromIso("2024-03-06T00:00:00Z")) / DEG).toBeCloseTo(-7.25, 1);
  });

  it("VN-EXT-033: heliographic positions on the image (west right, north up, Earth toward +z)", () => {
    const p = new Float64Array(3);
    // the disc centre is at latitude B0 on the central meridian
    heliographicToImage(5 * DEG, 0, 5 * DEG, p);
    expect([...p].map((v) => +v.toFixed(12))).toEqual([0, 0, 1]);
    // 90 deg west on the equator with B0 = 0 is the west limb
    heliographicToImage(0, 90 * DEG, 0, p);
    expect(p[0]).toBeCloseTo(1, 12);
    expect(p[2]).toBeCloseTo(0, 12);
    // with B0 > 0 the north pole tips toward Earth
    heliographicToImage(90 * DEG, 0, 7 * DEG, p);
    expect(p[2]).toBeCloseTo(Math.sin(7 * DEG), 12);
  });

  it("VN-EXT-033: a region's spots keep its area, count and extent, leader west", () => {
    // 0486 S16E18 area 2180, extent 19 deg, 74 spots (2003-10-28)
    const s = regionSpots([486, -16, -18, 2180, 19, 74], 0);
    expect(s).toHaveLength(40); // drawn spot count is capped; the panel gives the report's
    const area = s.reduce((a, x) => a + (1 - Math.cos(x[3])) * 1e6, 0);
    expect(area).toBeCloseTo(2180, 6);
    const lon = (x: Spot) => Math.atan2(x[0], x[2]) / DEG;
    expect(lon(s[0]!)).toBeCloseTo(-18 + 9.5, 6);
    expect(lon(s[1]!)).toBeCloseTo(-18 - 9.5, 6);
    for (const x of s) expect(lon(x)).toBeGreaterThanOrEqual(-27.5 - 1e-9);
    // same input, same spots
    expect(regionSpots([486, -16, -18, 2180, 19, 74], 0)).toEqual(s);
    expect(regionSpots([1, 0, 0, 10, 1, 0], 0)).toHaveLength(1);
  });

  it("VN-EXT-033: a spot's drawn size follows its area (a spot of A millionths covers 2A millionths of the disc at its centre)", () => {
    const size = 512;
    const img = rasterDisc([[0, 0, 1, spotRadius(2000)]], size, new Uint8Array(size * size * 4));
    const plain = rasterDisc([], size, new Uint8Array(size * size * 4));
    let dark = 0;
    let disc = 0;
    for (let k = 0; k < size * size; k++) {
      if (plain[4 * k]! > 0) disc++;
      if (img[4 * k]! < plain[4 * k]!) dark++;
    }
    expect(dark / disc).toBeGreaterThan(0.004 * 0.93);
    expect(dark / disc).toBeLessThan(0.004 * 1.07);
    // limb darkening: the centre brighter than near the limb, opaque inside, black outside
    const at = (i: number, j: number) => plain[4 * (j * size + i)]!;
    expect(at(256, 256)).toBeGreaterThan(at(256, 508) + 60);
    expect(at(0, 0)).toBe(0);
    expect(plain[4 * (256 * size + 256) + 3]).toBe(255);
    // the umbra darker than the penumbra
    const c = img[4 * (256 * size + 256)]!;
    expect(c).toBeLessThan(at(256, 256) * 0.3);
    // a spot on the far side leaves the disc untouched
    expect(rasterDisc([[0, 0, -1, spotRadius(2000)]], 64, new Uint8Array(64 * 64 * 4))).toEqual(
      rasterDisc([], 64, new Uint8Array(64 * 64 * 4)),
    );
  });

  it("VN-EXT-033: the report and the sunspot number for the time shown", () => {
    const days: SrsDay[] = [
      { date: "2003-10-27", ssn: 238, regions: [] },
      { date: "2003-10-28", ssn: 230, regions: [[486, -16, -18, 2180, 19, 74]] },
      { date: "2003-10-29", ssn: 330, regions: null },
      { date: "2003-10-30", ssn: 293, regions: null },
      { date: "2003-10-31", ssn: 266, regions: null },
    ];
    const ix = indexDays(days);
    const t = (iso: string) => tdbFromIso(iso);
    expect(reportAt(ix, t("2003-10-28T13:00:00Z"))!.day.date).toBe("2003-10-28");
    expect(reportAt(ix, t("2003-10-27T11:00:00Z"))!.day.date).toBe("2003-10-27");
    // the 29th has no report: the 28th's is drawn until a day after its valid time
    expect(reportAt(ix, t("2003-10-28T23:00:00Z"))!.day.date).toBe("2003-10-28");
    expect(reportAt(ix, t("2003-10-29T01:00:00Z"))).toBeNull();
    expect(dayAt(ix, t("2003-10-29T23:59:59Z"))!.ssn).toBe(330);
    expect(dayAt(ix, t("2003-10-30T00:00:00Z"))!.ssn).toBe(293);
    expect(dayAt(ix, t("2003-10-26T12:00:00Z"))).toBeNull();
    expect(dayAt(ix, t("2003-11-02T00:00:00Z"))).toBeNull();
    expect(hmiNear(0, 2 * 86400)).toBe(true);
    expect(hmiNear(0, 2 * 86400 + 1)).toBe(false);
  });
});
