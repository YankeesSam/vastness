import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import landings from "../../data/landings.json";
import { parseWaypoints, ROVERS, SOL_SECONDS, toTraverse } from "./parse.ts";

const fixture = (f: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../testdata/traverse/${f}`, import.meta.url), "utf8"));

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
    const rover = ROVERS[0]!;
    const t = toTraverse(rover, parseWaypoints(fixture("msl-waypoints.json")), "2026-12-04");
    expect(t).toMatchObject({ site: 8000044, name: "Curiosity", solSeconds: SOL_SECONDS, retrieved: "2026-12-04" });
    // sols 3 and 5 are the same spot at 0 m: merged into one point at sol 5
    expect(t.points[0]).toEqual([5, -4.589467, 137.441633, 0]);
    expect(t.points.at(-1)).toEqual([5091, -4.827116, 137.3886, 38714]);
    expect(t.source).toMatch(/^https:\/\/mars\.nasa\.gov\/mmgis-maps\/MSL\//);
  });

  it("VN-EXT-031: each rover is a landing site, and its first waypoint is near the published landing point", () => {
    for (const r of ROVERS) {
      const site = landings.sites.find((s) => s.id === r.site)!;
      expect(site.name).toBe(r.name);
      const w = parseWaypoints(fixture(r.site === 8000044 ? "msl-waypoints.json" : "m2020-waypoints.json"))[0]!;
      // within 0.01 degree (600 m on Mars) of data/landings.json
      expect(Math.abs(w.lat - site.lat)).toBeLessThan(0.01);
      expect(Math.abs(w.lon - site.lon)).toBeLessThan(0.01);
    }
  });
});
