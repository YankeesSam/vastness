import { describe, expect, it } from "vitest";
import landings from "../../data/landings.json";
import table from "../../data/traverse/apollo17.json";
import { apolloTraverse, getSeconds, type ApolloTable } from "./apollo.ts";

const h = (get: string): number => (getSeconds(get) - getSeconds("110:21:58")) / 3600;

describe("Apollo LRV traverse (VN-EXT-031)", () => {
  const t = apolloTraverse(table as ApolloTable);

  it("VN-EXT-031: the landing instant is range zero plus the landing's elapsed time (Mission Report)", () => {
    expect(getSeconds("110:21:58")).toBe(110 * 3600 + 21 * 60 + 58);
    expect(() => getSeconds("110:61:00")).toThrow(/elapsed time/);
    // range zero 1972-12-07 05:33:00 UTC + 110:21:58 = 1972-12-11 19:54:58 UTC
    expect(t.landingUtc).toBe("1972-12-11T19:54:58Z");
    expect(t).toMatchObject({ site: 8000026, name: "Apollo 17", unit: "hour", solSeconds: 3600, landingSol: 0 });
  });

  it("VN-EXT-031: each stop is an arrival and a departure at the LRV's parking place, with the measured route length", () => {
    // deployed at the LM at 115:13:50, 4 h 51 min 52 s after landing
    expect(t.points[0]).toEqual([4.864444, 20.19091, 30.77168, 0]);
    // arrived at station 1 at 119:24:02 after 1.258 km (Haase et al. Table 4), left at 119:56:47
    const sta1 = t.points.filter((p) => p[1] === 20.1569 && p[2] === 30.78653);
    expect(sta1).toEqual([
      [Number(h("119:24:02").toFixed(6)), 20.1569, 30.78653, 1258],
      [Number(h("119:56:47").toFixed(6)), 20.1569, 30.78653, 1258],
    ]);
    const at = (get: string) => t.points.find((p) => p[0] === Number(h(get).toFixed(6)))!;
    expect(at("120:36:15")[3]).toBe(2530); // EVA 1: 2.530 km
    expect(at("140:01:30")[3]).toBe(2530 + 8224); // station 2, by way of the SEP site
    expect(at("144:32:24")[3]).toBe(2530 + 18147); // EVA 2: 18.147 km
    expect(at("166:37:51")[3]).toBe(2530 + 18147 + 10527); // EVA 3: 10.527 km
    // the SEP stop on the way back from station 1: the short hop to the LM is a straight line (~131 m on the Moon)
    const sep = at("120:11:02");
    expect(sep.slice(1, 3)).toEqual([20.19179, 30.7762]);
    expect(2530 - sep[3]!).toBeGreaterThan(125);
    expect(2530 - sep[3]!).toBeLessThan(140);
    // the last move, to film the ascent, ends at the LRV's final place (LROC sees it there)
    expect(t.points.at(-1)!.slice(0, 3)).toEqual([Number(h("167:39:57").toFixed(6)), 20.18948, 30.77634]);
    for (let i = 1; i < t.points.length; i++) {
      expect(t.points[i]![0]).toBeGreaterThanOrEqual(t.points[i - 1]![0]!);
      expect(t.points[i]![3]).toBeGreaterThanOrEqual(t.points[i - 1]![3]!);
    }
  });

  it("VN-EXT-031: it starts at the published landing point and refuses a place or leg it does not know", () => {
    const site = landings.sites.find((s) => s.id === 8000026)!;
    // Haase et al.'s LM and NSSDCA's (Wagner et al.) agree to within 0.002 degree (60 m)
    expect(Math.abs(t.points[0]![1]! - site.lat)).toBeLessThan(0.002);
    expect(Math.abs(t.points[0]![2]! - site.lon)).toBeLessThan(0.002);
    const bad = structuredClone(table) as ApolloTable;
    bad.events[2]!.at = "10";
    expect(() => apolloTraverse(bad)).toThrow(/place 10/);
    const noLeg = structuredClone(table) as ApolloTable;
    noLeg.legs = noLeg.legs.filter((l) => l.to !== "3");
    expect(() => apolloTraverse(noLeg)).toThrow(/no leg from 2 to 3/);
  });
});
