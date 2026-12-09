import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import landings from "../../data/landings.json";
import {
  landingFrameToLatLon,
  parseMerZip,
  parseMpfIndex,
  parseWaypoints,
  parseZhurongXlsx,
  ROVERS,
  SOL_SECONDS,
  toTraverse,
} from "./parse.ts";

const fixture = (f: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../testdata/traverse/${f}`, import.meta.url), "utf8"));
const mpfIndex = (): string =>
  readFileSync(new URL("../../testdata/traverse/mpf-rover-index-excerpt.tab", import.meta.url), "utf8");
const SOJOURNER = ROVERS.find((r) => r.format === "mpf")!;
const mpfOptions = {
  lat0: SOJOURNER.origin!.lat,
  lon0: SOJOURNER.origin!.lon,
  landingUtc: SOJOURNER.landingUtc,
  landingSol: SOJOURNER.landingSol,
};

describe("rover traverses (VN-EXT-031)", () => {
  it("VN-EXT-031: reads Curiosity's recorded MMGIS waypoints: sol, latitude, east longitude, total distance", () => {
    const w = parseWaypoints(fixture("msl-waypoints.json"));
    expect(w[0]).toEqual({ sol: 3, lat: -4.589467, lon: 137.441633, distM: 0 });
    expect(w.at(-1)).toEqual({ sol: 5091, lat: -4.82711605, lon: 137.3886, distM: 38714 });
    for (let i = 1; i < w.length; i++) expect(w[i]!.distM).toBeGreaterThanOrEqual(w[i - 1]!.distM);
    expect(() => parseWaypoints({})).toThrow(/FeatureCollection/);
  });

  it("VN-EXT-031: drops Perseverance's localizations without a total distance (recorded mid-drive fix, sol 2022)", () => {
    const w = parseWaypoints(fixture("m2020-waypoints.json"));
    expect(w.map((p) => p.sol)).toEqual([13, 14, 15, 16, 1021, 1041, 2022]);
    expect(w.at(-1)!.distM).toBe(45245.71);
  });

  it("VN-EXT-031: the track keeps drive order, rounds, merges repeated spots and names its source", () => {
    const rover = ROVERS.find((r) => r.name === "Curiosity")!;
    const t = toTraverse(rover, parseWaypoints(fixture("msl-waypoints.json")), "2026-12-04");
    expect(t).toMatchObject({ site: 8000044, name: "Curiosity", solSeconds: SOL_SECONDS, retrieved: "2026-12-04" });
    // sols 3 and 5 are the same spot at 0 m: merged into one point at sol 5
    expect(t.points[0]).toEqual([5, -4.589467, 137.441633, 0]);
    expect(t.points.at(-1)).toEqual([5091, -4.827116, 137.3886, 38714]);
    expect(t.source).toMatch(/^https:\/\/mars\.nasa\.gov\/mmgis-maps\/MSL\//);
  });

  it("VN-EXT-031: reads Spirit's PDS Geosciences traverse (recorded excerpt): end sol, Mars 2000 sphere, path length", () => {
    const zip = new Uint8Array(
      readFileSync(new URL("../../testdata/traverse/mera-traverse-excerpt.zip", import.meta.url)),
    );
    const w = parseMerZip(zip);
    expect(w).toHaveLength(15);
    expect(w[0]).toEqual({ sol: 1, lat: -14.565828, lon: 175.475837, distM: 0 });
    // 1e-6 degree of latitude on the 3,396.19 km sphere is 5.93 cm
    expect(w[6]!.distM).toBeCloseTo(0.0593, 4);
    expect(w.at(-1)).toMatchObject({ sol: 2209, lat: -14.600366, lon: 175.525377 });
    const spirit = ROVERS.find((r) => r.name === "Spirit")!;
    const t = toTraverse(spirit, w, "2026-12-04");
    expect(t.landingSol).toBe(1); // MER counts the landing sol as sol 1
    expect(t.points.slice(0, 3)).toEqual([
      [6, -14.565828, 175.475837, 0],
      [10, -14.565827, 175.475837, 0.1],
      [10, -14.565822, 175.475837, 0.4],
    ]);
    expect(t.points).toHaveLength(4);
    expect(t.points.at(-1)![0]).toBe(2209);
    expect(() => parseMerZip(new Uint8Array(30))).toThrow(/zip/);
  });

  it("VN-EXT-031: east and north metres from a landing site to latitude and longitude on the sphere", () => {
    // 1 km north on a 3,396.19 km sphere is 0.0168706 degree (1000 / 3,396,190 rad); 1 km east at 60 N twice that
    expect(landingFrameToLatLon(0, 1000, 0, 0, 3_396_190).lat).toBeCloseTo(0.0168706, 7);
    const e = landingFrameToLatLon(1000, 0, 60, 10, 3_396_190);
    expect(e.lat).toBe(60);
    expect(e.lon - 10).toBeCloseTo(2 * 0.0168706, 6);
  });

  it("VN-EXT-031: reads Zhurong's recorded Nature Geoscience source data: positions by sol, mileage at each stop", () => {
    const xlsx = new Uint8Array(
      readFileSync(new URL("../../testdata/traverse/zhurong-source-data.xlsx", import.meta.url)),
    );
    const w = parseZhurongXlsx(xlsx, 25.066, 109.925);
    expect(w).toHaveLength(35);
    // on the lander on sol 6, then sol 8: 5.563 m east, 0.085 m north, 5.48 m driven
    expect(w[0]).toEqual({ sol: 6, lat: 25.066, lon: 109.925, distM: 0.11796204000711 });
    expect(w[1]!.sol).toBe(8);
    expect(w[1]!.distM).toBeCloseTo(5.4803, 4);
    expect((w[1]!.lon - 109.925) * (Math.PI / 180) * 3_396_190 * Math.cos((25.066 * Math.PI) / 180)).toBeCloseTo(
      5.563,
      3,
    );
    // the stop list's second "8" is sol 18 (the positions sheet says 18)
    expect(w[5]).toMatchObject({ sol: 18 });
    expect(w[5]!.distM).toBeCloseTo(27.1586, 4);
    expect(w.at(-1)!.sol).toBe(60);
    expect(w.at(-1)!.distM).toBeCloseTo(450.8587, 4);
    // 377 m south of the lander on sol 60
    expect((25.066 - w.at(-1)!.lat) * (Math.PI / 180) * 3_396_190).toBeCloseTo(377.367, 2);
  });

  it("VN-EXT-031: reads Sojourner's recorded PDS rover camera index (T-193): image time, metres north and east of the lander", () => {
    const w = parseMpfIndex(mpfIndex(), mpfOptions);
    // 70 rows: the two at 0, 0 (sol 6, 07:28 UT) carry no position
    expect(w).toHaveLength(68);
    // sol 1, 02:18:30 UT on 5 July 1997: on its petal, 0.9 m east of the lander reference
    expect(w[0]!.sol).toBeCloseTo(1 + (9 * 3600 + 21 * 60 + 30.266) / SOL_SECONDS, 4);
    expect(w[0]!.lat).toBe(19.095);
    expect((w[0]!.lon + 33.253) * (Math.PI / 180) * 3_396_190 * Math.cos((19.095 * Math.PI) / 180)).toBeCloseTo(0.9, 3);
    // the sol counted from the landing instant is the archive's sol for every image
    for (const p of w) expect(Math.floor(p.sol)).toBe(p.archiveSol);
    // sol 6: 4.259 m north, 3.671 m west, then a step to 4.727 N 3.280 W
    const s6 = w.find((p) => p.archiveSol === 6)!;
    expect((s6.lat - 19.095) * (Math.PI / 180) * 3_396_190).toBeCloseTo(4.259, 3);
    const d6 = w.filter((p) => p.archiveSol === 6).at(-1)!.distM - s6.distM;
    expect(d6).toBeCloseTo(Math.hypot(4.727 - 4.259, -3.28 + 3.671), 6);
    expect(w.at(-1)).toMatchObject({ archiveSol: 79 });
    expect(() => parseMpfIndex("x\n", mpfOptions)).toThrow(/bad row/);
  });

  it("VN-EXT-031: Sojourner's track carries its own precision note and merges the images at one spot", () => {
    const t = toTraverse(SOJOURNER, parseMpfIndex(mpfIndex(), mpfOptions), "2026-12-09");
    expect(t).toMatchObject({ site: 8000039, landingSol: 1, landingUtc: "1997-07-04T16:57:00Z" });
    expect(t.precision).toMatch(/dead-reckoned/);
    // 68 images at 4 spots: the petal, two on sol 6, one on sol 79
    expect(t.points).toHaveLength(4);
    expect(t.points.map((p) => Math.floor(p[0]!))).toEqual([1, 6, 6, 79]);
  });

  it("VN-EXT-031: each rover is a landing site, and its first waypoint is near the published landing point", () => {
    const first: Record<number, { lat: number; lon: number }> = {
      8000041: parseMerZip(
        new Uint8Array(readFileSync(new URL("../../testdata/traverse/mera-traverse-excerpt.zip", import.meta.url))),
      )[0]!,
      8000044: parseWaypoints(fixture("msl-waypoints.json"))[0]!,
      8000046: parseWaypoints(fixture("m2020-waypoints.json"))[0]!,
      8000039: parseMpfIndex(mpfIndex(), mpfOptions)[0]!,
      8000047: parseZhurongXlsx(
        new Uint8Array(readFileSync(new URL("../../testdata/traverse/zhurong-source-data.xlsx", import.meta.url))),
        25.066,
        109.925,
      )[0]!,
    };
    expect(ROVERS.map((r) => r.name)).toEqual([
      "Spirit",
      "Opportunity",
      "Curiosity",
      "Perseverance",
      "Zhurong",
      "Mars Pathfinder and Sojourner",
    ]);
    for (const r of ROVERS) {
      const site = landings.sites.find((s) => s.id === r.site)!;
      expect(site.name).toBe(r.name);
      const w = first[r.site];
      if (!w) continue; // Opportunity: its built file is checked in src/core/traverse.test.ts
      // within 0.01 degree (600 m on Mars) of data/landings.json
      expect(Math.abs(w.lat - site.lat)).toBeLessThan(0.01);
      expect(Math.abs(w.lon - site.lon)).toBeLessThan(0.01);
    }
  });
});
