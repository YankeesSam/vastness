import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import landings from "../../data/landings.json";
import { createRoverState, readTraverse, roverAt } from "../../src/core/traverse.ts";
import { arc } from "./apollo.ts";
import {
  chainPath,
  lunarDayTraverse,
  parseLrocLines,
  parseLrocPoints,
  pathTraverse,
  sightingTraverse,
  snap,
  type LunarDayTable,
  type SightingTable,
} from "./lroc.ts";

const fixture = (f: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../testdata/traverse/${f}`, import.meta.url), "utf8"));
const table = <T>(f: string): T =>
  JSON.parse(readFileSync(new URL(`../../data/traverse/${f}`, import.meta.url), "utf8")) as T;
const DAY = 86_400_000;

describe("rover traverses from LROC featured-site GeoJSON (VN-EXT-031, T-170)", () => {
  it("VN-EXT-031: reads LROC's line pieces and points as latitude and east longitude", () => {
    const lines = parseLrocLines(fixture("luna_lunokhod1_traverse.geojson"));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toHaveLength(831);
    expect(lines[0]![0]).toEqual({ lat: 38.237630063168623, lon: -35.001603698564089 });
    const stops = parseLrocPoints(fixture("luna_lunokhod1_traverse_stops.geojson"));
    expect(stops.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const seen = parseLrocPoints(fixture("luna_change_4_rover_points.geojson"));
    expect(seen).toHaveLength(52);
    expect(seen[0]).toMatchObject({ date: "2019-02-01", image: "M1303619844" });
    expect(() => parseLrocLines({ type: "Feature" })).toThrow(/FeatureCollection/);
  });

  it("VN-EXT-031: pieces chain in order within the gap allowed, skipped pieces left out", () => {
    const a = [
      { lat: 0, lon: 0 },
      { lat: 0, lon: 0.001 },
    ];
    const b = [
      { lat: 0, lon: 0.0011 },
      { lat: 0, lon: 0.002 },
    ];
    const spur = [{ lat: 1, lon: 1 }];
    expect(chainPath([a, spur, b], { skip: [1], maxGapM: 5 })).toEqual([...a, ...b]);
    expect(() => chainPath([a, spur, b], { skip: [], maxGapM: 5 })).toThrow(/piece 1 starts .* m from/);
  });

  it("VN-EXT-031: snapping finds each place on the path in drive order, never going back", () => {
    const path = [0, 1, 2, 3, 2, 1].map((k) => ({ lat: 0, lon: k * 0.001 }));
    // the second visit to lon 0.001 is the later vertex 5, after vertex 3
    expect(
      snap(
        path,
        [
          { lat: 0, lon: 0.003 },
          { lat: 0, lon: 0.001 },
        ],
        1,
      ),
    ).toEqual([3, 5]);
    expect(() => snap(path, [{ lat: 0.01, lon: 0 }], 1)).toThrow(/m from the path/);
  });

  it("VN-EXT-031: between fixes the rover follows the path at an even pace; a fix held is a stop", () => {
    const path = [0, 1, 3].map((k) => ({ lat: 0, lon: k * 0.001 }));
    const base = {
      site: 1,
      name: "T",
      source: "s",
      credit: "c",
      retrieved: "2026-12-09",
      landingUtc: "2019-01-03T00:00:00Z",
      precision: "p",
      path,
    };
    const f = pathTraverse({
      ...base,
      fixes: [
        { ms: Date.parse("2019-01-03T00:00:00Z"), i: 0 },
        { ms: Date.parse("2019-01-06T00:00:00Z"), i: 2 },
        { ms: Date.parse("2019-01-10T00:00:00Z"), i: 2 },
      ],
    });
    expect(f.unit).toBe("day");
    expect(f.precision).toBe("p");
    const leg = arc(path[0]!, path[2]!);
    expect(f.points.map((p) => p[0])).toEqual([0, 1, 3, 7]);
    expect(f.points.map((p) => p[3])).toEqual([
      0,
      Number((leg / 3).toFixed(1)),
      Number(leg.toFixed(1)),
      Number(leg.toFixed(1)),
    ]);
    expect(() =>
      pathTraverse({
        ...base,
        fixes: [
          { ms: 0, i: 2 },
          { ms: 1, i: 0 },
        ],
      }),
    ).toThrow(/goes back/);
  });

  it("VN-EXT-031: Lunokhod 1: LROC's nine stops are the lunar-night places, the path ends at the final position", () => {
    const t = table<LunarDayTable>("lunokhod1.json");
    const lines = parseLrocLines(fixture("luna_lunokhod1_traverse.geojson"));
    const stops = parseLrocPoints(fixture("luna_lunokhod1_traverse_stops.geojson"));
    const tr = readTraverse(lunarDayTraverse(t, lines, stops));
    const n = tr.sol.length;
    // LROC: the final position 38.3151705 N, 35.0079815 W (luna_lunokhod_rvrs); the traced path ends within 2 m
    expect(arc({ lat: tr.lat[n - 1]!, lon: tr.lon[n - 1]! }, { lat: 38.3151705, lon: -35.0079815 })).toBeLessThan(2);
    // the path is 9.44 km on the 1737.4 km sphere; the odometer gave 10.54 km (wheel slip and turns in place)
    expect(tr.dist[n - 1]).toBeGreaterThan(9400);
    expect(tr.dist[n - 1]).toBeLessThan(9500);
    expect(t.days.reduce((a, d) => a + d.m, 0)).toBe(10540);
    const at = (iso: string) =>
      roverAt(tr, tr.landing + (Date.parse(iso) - Date.parse(t.landingUtc)) / 1000, createRoverState());
    // first lunar night (25 Nov-7 Dec 1970): parked at stop 1, 196 m along the path (odometer: 197 m)
    const s1 = at("1970-12-01T00:00:00Z");
    expect(arc(s1, stops[0]!)).toBeLessThan(1);
    expect(s1.distM).toBeGreaterThan(190);
    expect(s1.distM).toBeLessThan(200);
    // 18 Jan 1971: back near the Luna 17 lander (astronaut.ru); third night at stop 3, about 190 m north of it
    expect(arc(at("1971-01-25T00:00:00Z"), stops[2]!)).toBeLessThan(6);
    // ninth night (18 Jul-1 Aug 1971) at stop 9
    expect(arc(at("1971-07-25T00:00:00Z"), stops[8]!)).toBeLessThan(5);
    // before egress it is on the lander, LROC's Luna 17 (38.23764 N, 35.00179 W) within 15 m
    expect(arc(at("1970-11-17T05:00:00Z"), { lat: 38.23764, lon: -35.00179 })).toBeLessThan(15);
  });

  it("VN-EXT-031: Yutu-2: each LROC sighting is where the rover stands on that image's day", () => {
    const t = table<SightingTable>("yutu2.json");
    const lines = parseLrocLines(fixture("luna_change_4_traverse.geojson"));
    const seen = parseLrocPoints(fixture("luna_change_4_rover_points.geojson"));
    const tr = readTraverse(sightingTraverse(t, lines, seen));
    const at = (iso: string) =>
      roverAt(tr, tr.landing + (Date.parse(iso) - Date.parse(t.landingUtc)) / 1000, createRoverState());
    for (const s of seen) {
      const r = at(`${s.date}T12:00:00Z`);
      expect(arc(r, s), `${s.date} ${s.image}`).toBeLessThan(t.snapM);
    }
    // the last sighting, 14 Jan 2026, at the path's end
    const n = tr.sol.length;
    expect(tr.sol[n - 1]).toBeCloseTo((Date.parse("2026-01-14T12:00:00Z") - Date.parse(t.landingUtc)) / DAY, 5);
    // traced on the images, about 1.8 km by January 2026
    expect(tr.dist[n - 1]).toBeGreaterThan(1700);
    expect(tr.dist[n - 1]).toBeLessThan(1900);
    // on the lander until it rolled off (14:22 UTC, 3 Jan 2019): LROC's Chang'e 4 lander within 40 m
    expect(arc(at("2019-01-03T10:00:00Z"), { lat: -45.4561, lon: 177.5885 })).toBeLessThan(40);
  });

  it("VN-EXT-031: the landing markers stand on LROC's landers, where the traverses start", () => {
    const site = (id: number) => landings.sites.find((s) => s.id === id)!;
    expect(arc(site(8000021), { lat: 38.23764, lon: -35.00179 })).toBeLessThan(1);
    expect(arc(site(8000030), { lat: -45.4561, lon: 177.5885 })).toBeLessThan(1);
  });
});
