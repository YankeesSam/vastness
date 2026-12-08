import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createRoverState, readTraverse, roverAt } from "../../src/core/traverse.ts";
import { datedTraverse, type DatedTable } from "./lunokhod.ts";

const table = (over: Partial<DatedTable> = {}): DatedTable => ({
  site: 1,
  name: "Test",
  credit: "c",
  retrieved: "2026-12-08",
  landingUtc: "1973-01-15T23:35:00Z",
  landingSource: "l",
  placesSource: "p",
  daysSource: "d",
  eventsSource: "e",
  places: { A: { lat: 0, lon: 0, what: "a" }, B: { lat: 0, lon: 0.1, what: "b" }, C: { lat: 0, lon: 0.4, what: "c" } },
  days: [
    { day: 1, dates: "", m: 600 },
    { day: 2, dates: "", m: 1000 },
  ],
  events: [
    { date: "1973-01-16", at: "A", day: 1, what: "" },
    { date: "1973-01-16", at: "B", day: 1, what: "" },
    { date: "1973-01-20", at: "B", day: 1, what: "" },
    { date: "1973-02-10", at: "C", day: 2, what: "" },
  ],
  ...over,
});

describe("Lunokhod traverse from dated places (VN-EXT-031, T-178)", () => {
  it("VN-EXT-031: a place is dated to its calendar day, places sharing a day spaced through it", () => {
    const f = datedTraverse(table());
    expect(f.unit).toBe("day");
    expect(f.solSeconds).toBe(86400);
    expect(f.landingUtc).toBe("1973-01-15T23:35:00Z");
    // landing 23:35 on 15 Jan; A and B on 16 Jan at 1/3 and 2/3 of the day; the 20th at its noon
    const land = 23 / 24 + 35 / 1440;
    expect(f.points[0]![0]).toBeCloseTo(1 + 1 / 3 - land, 6);
    expect(f.points[1]![0]).toBeCloseTo(1 + 2 / 3 - land, 6);
    expect(f.points[2]![0]).toBeCloseTo(5.5 - land, 6);
    expect(f.points[3]![0]).toBeCloseTo(26.5 - land, 6);
  });

  it("VN-EXT-031: distance runs along the straight legs, scaled to each lunar day's measured length", () => {
    const f = datedTraverse(table());
    expect(f.points.map((p) => p[3])).toEqual([0, 600, 600, 1600]);
    expect(f.points.map((p) => p[2])).toEqual([0, 0.1, 0.1, 0.4]);
  });

  it("VN-EXT-031: a day without a move, an unknown place or day, or a date going back is refused", () => {
    expect(() => datedTraverse(table({ days: [{ day: 1, dates: "", m: 600 }] }))).toThrow(/day 2/);
    const ev = table().events;
    expect(() => datedTraverse(table({ events: [...ev, { date: "1973-02-11", at: "Z", day: 2, what: "" }] }))).toThrow(
      /no place Z/,
    );
    expect(() => datedTraverse(table({ events: [...ev, { date: "1973-02-01", at: "A", day: 2, what: "" }] }))).toThrow(
      /goes back/,
    );
    expect(() =>
      datedTraverse(
        table({
          events: [ev[0]!, { date: "1973-01-17", at: "A", day: 1, what: "" }, { ...ev[3]!, at: "C" }],
          days: [
            { day: 1, dates: "", m: 600 },
            { day: 2, dates: "", m: 1000 },
          ],
        }),
      ),
    ).toThrow(/day 1 does not move/);
  });

  it("VN-EXT-031: Lunokhod 2 (Karachevtseva et al. 2017): 39,105 m over five lunar days, ending at its final place", () => {
    const t = JSON.parse(
      readFileSync(new URL("../../data/traverse/lunokhod2.json", import.meta.url), "utf8"),
    ) as DatedTable;
    const tr = readTraverse(datedTraverse(t));
    const n = tr.sol.length;
    expect(n).toBe(t.events.length);
    // Table 7 point 1 (landing site) and point 21 (final position, 10 May 1973)
    expect([tr.lat[0], tr.lon[0]]).toEqual([25.9991, 30.40754]);
    expect([tr.lat[n - 1], tr.lon[n - 1]]).toEqual([25.83233, 30.92211]);
    // Table 4: 1299, 10,034, 17,622, 9136 and 1014 m; total 39,105 m
    expect(tr.dist[n - 1]).toBeCloseTo(39105, 1);
    const night = (k: number): number => t.events.findIndex((e) => e.at === `N${k}`);
    expect(tr.dist[night(1)]).toBeCloseTo(1299, 1);
    expect(tr.dist[night(3)]).toBeCloseTo(1299 + 10034 + 17622, 1);
    // during the third lunar night (22 Mar-8 Apr 1973) the rover is parked at Table 6's third night place
    const s = roverAt(tr, tr.landing + 75 * 86400, createRoverState());
    expect([s.lat, s.lon]).toEqual([25.82145, 30.84048]);
    expect(s.sol).toBe(75);
  });
});
