import { describe, expect, it } from "vitest";
import landings from "../../data/landings.json";
import apollo15 from "../../data/traverse/apollo15.json";
import apollo16 from "../../data/traverse/apollo16.json";
import table from "../../data/traverse/apollo17.json";
import {
  apolloTraverse,
  dayGetSeconds,
  getSeconds,
  MOON_RADIUS_M,
  navPosition,
  navTraverse,
  type ApolloTable,
  type NavTable,
} from "./apollo.ts";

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

describe("Apollo LRV traverse from navigation readouts (VN-EXT-031)", () => {
  const sec = (h: number, m: number, s: number): number => h * 3600 + m * 60 + s;

  it("VN-EXT-031: TN D-7469 times are day, hour, minute, second of ground elapsed time", () => {
    expect(dayGetSeconds("05 01 33 57")).toBe(sec(121, 33, 57));
    expect(() => dayGetSeconds("05 01 63 57")).toThrow(/elapsed time/);
  });

  it("VN-EXT-031: a readout is the bearing and range TO the origin, so the rover stands opposite the bearing", () => {
    const o = { lat: 0, lon: 0 };
    // bearing 0 (the LM due north): the rover 1 km south
    const s = navPosition(o, 0, 1000);
    expect((s.lat * Math.PI * MOON_RADIUS_M) / 180).toBeCloseTo(-1000, 6);
    expect(s.lon).toBeCloseTo(0, 12);
    // bearing 90 (the LM due east): the rover 1 km west
    const w = navPosition(o, 90, 1000);
    expect((w.lon * Math.PI * MOON_RADIUS_M) / 180).toBeCloseTo(-1000, 6);
  });

  it("VN-EXT-031: on Apollo 17 the reduction lands each station within the 600 m navigation specification of Haase et al.'s LRV place", () => {
    // TN D-7469 Tables 15-17, arrival readouts (bearing deg, range km); traverses I and II were initialized at the
    // SEP site, III near the LM. TN D-7469 Table 1: vehicle accuracy 600 m at 5 km.
    const a17 = table as ApolloTable;
    const arrivals: [string, "SEP" | "LM", number, number][] = [
      ["1", "SEP", 346, 1.1],
      ["2", "SEP", 71, 7.6],
      ["3", "SEP", 87, 6.0],
      ["4", "SEP", 102, 4.4],
      ["5", "SEP", 86, 1.4],
      ["6", "LM", 192, 3.1],
      ["7", "LM", 200, 3.3],
      ["8", "LM", 226, 4.0],
      ["9", "LM", 230, 2.2],
    ];
    const r = Math.PI / 180;
    for (const [st, origin, b, km] of arrivals) {
      const p = navPosition(a17.places[origin]!, b, km * 1000);
      const q = a17.places[st]!;
      const off = Math.hypot((p.lat - q.lat) * r, (p.lon - q.lon) * r * Math.cos(q.lat * r)) * MOON_RADIUS_M;
      expect(off, `station ${st}`).toBeLessThan(600);
      // the opposite convention (bearing FROM the origin) would put station 1 more than 2 km away
      const flip = navPosition(a17.places[origin]!, b + 180, km * 1000);
      const offFlip = Math.hypot((flip.lat - q.lat) * r, (flip.lon - q.lon) * r * Math.cos(q.lat * r)) * MOON_RADIUS_M;
      expect(offFlip, `station ${st} flipped`).toBeGreaterThan(2000);
    }
  });

  const a15 = navTraverse(apollo15 as NavTable);
  const h15 = (get: string): number => Number(((dayGetSeconds(get) - sec(104, 42, 29)) / 3600).toFixed(6));
  const at = (t: ReturnType<typeof navTraverse>, x: number) => t.points.filter((p) => p[0] === x);

  it("VN-EXT-031: Apollo 15 lands at range zero plus 104:42:29 and counts hours after landing", () => {
    // Mission Report Table 3-I: range zero 1971-07-26 13:34:00 G.m.t., lunar landing 104:42:29
    expect(a15.landingUtc).toBe("1971-07-30T22:16:29Z");
    expect(a15).toMatchObject({ site: 8000023, name: "Apollo 15", unit: "hour", solSeconds: 3600, landingSol: 0 });
    expect(a15.precision).toMatch(/navigation system/);
  });

  it("VN-EXT-031: Apollo 15 stops from the readouts, distances from the odometer totals, rows without a readout dropped", () => {
    // the first point: navigation initialization at the LM, 121:33:57
    expect(a15.points[0]).toEqual([h15("05 01 33 57"), 26.13239, 3.6333, 0]);
    // Station 1 (Elbow): 3200 m at bearing 11 deg, arrival and departure at one place
    const s1 = navPosition({ lat: 26.13239, lon: 3.6333 }, 11, 3200);
    const arrive = at(a15, h15("05 02 10 33"))[0]!;
    const leave = at(a15, h15("05 02 29 05"))[0]!;
    expect(arrive[1]).toBeCloseTo(s1.lat, 6);
    expect(arrive[2]).toBeCloseTo(s1.lon, 6);
    expect(leave.slice(1)).toEqual(arrive.slice(1));
    // the Rhysling stop has no readout
    expect(at(a15, h15("05 03 42 50"))).toEqual([]);
    // TN D-7469 Table 3 odometer: 10.3, 12.5, 5.1 km
    expect(at(a15, h15("05 04 00 46"))[0]![3]).toBe(10300);
    expect(at(a15, h15("06 03 08 32"))[0]![3]).toBe(22800);
    expect(a15.points.at(-1)![3]).toBe(27900);
    // traverse III starts at the ALSEP site and ends at the LM
    expect(at(a15, h15("06 20 41 49"))[0]!.slice(1, 3)).toEqual([26.13406, 3.62991]);
    expect(a15.points.at(-1)!.slice(0, 3)).toEqual([h15("06 22 45 45"), 26.13239, 3.6333]);
    for (let i = 1; i < a15.points.length; i++) {
      expect(a15.points[i]![0]).toBeGreaterThan(a15.points[i - 1]![0]!);
      expect(a15.points[i]![3]).toBeGreaterThanOrEqual(a15.points[i - 1]![3]!);
    }
  });

  it("VN-EXT-031: Apollo 15 readout times agree with the Mission Report's Table 4-I within a minute", () => {
    // Mission Report Table 4-I: arrived at station 1 122:10:46, station 2 122:34:44, station 6 143:53:46 (TN: "Stop
    // on the Front"), station 4 146:28:59
    const pairs: [string, number][] = [
      ["05 02 10 33", sec(122, 10, 46)],
      ["05 02 34 55", sec(122, 34, 44)],
      ["05 23 53 02", sec(143, 53, 46)],
      ["06 02 28 59", sec(146, 28, 59)],
    ];
    for (const [tn, mr] of pairs) expect(Math.abs(dayGetSeconds(tn) - mr)).toBeLessThan(60);
  });

  it("VN-EXT-031: a table refuses an unknown origin or place and a traverse without movement", () => {
    const bad = structuredClone(apollo15) as NavTable;
    bad.traverses[2]!.origin = "SEP";
    expect(() => navTraverse(bad)).toThrow(/no place SEP/);
    const still = structuredClone(apollo15) as NavTable;
    still.traverses[0]!.rows = still.traverses[0]!.rows.slice(0, 2);
    expect(() => navTraverse(still)).toThrow(/does not move/);
  });
});

describe("Apollo 16 LRV traverse from navigation readouts (VN-EXT-031)", () => {
  const a16 = navTraverse(apollo16 as NavTable);
  const h16 = (get: string): number => Number(((dayGetSeconds(get) - getSeconds("104:29:35")) / 3600).toFixed(6));
  const at = (x: number) => a16.points.filter((p) => p[0] === x);

  it("VN-EXT-031: Apollo 16 lands at range zero plus 104:29:35; the clock updates are not in the times", () => {
    // Mission Report Table 3-I: range zero 1972-04-16 17:54:00 G.m.t., lunar landing 104:29:35; its times and
    // TN D-7469's leave out the +00:11:48 Mission Control Center update: station 4 (Crown) at 144:07:26 in both
    expect(a16.landingUtc).toBe("1972-04-21T02:23:35Z");
    expect(a16).toMatchObject({ site: 8000025, name: "Apollo 16", unit: "hour" });
    expect(dayGetSeconds("06 00 07 26")).toBe(getSeconds("144:07:26"));
    // station 1 (Plum): Mission Report 123:23:54, TN 123:24:08
    expect(Math.abs(dayGetSeconds("05 03 24 08") - getSeconds("123:23:54"))).toBeLessThan(60);
  });

  it("VN-EXT-031: Apollo 16 stations from the readouts, odometer totals per traverse, the LRV's final place from LROC", () => {
    // station 4 (Crown): 4.1 km at bearing 354 from the LM, held from arrival to departure
    const s4 = navPosition({ lat: -8.9734, lon: 15.5011 }, 354, 4100);
    const crown = [...at(h16("06 00 07 26")), ...at(h16("06 01 05 16"))];
    expect(crown).toHaveLength(2);
    for (const p of crown) {
      expect(p[1]).toBeCloseTo(s4.lat, 6);
      expect(p[2]).toBeCloseTo(s4.lon, 6);
    }
    // TN D-7469 Table 8 odometer: 4.2, 11.3, 11.1 km (traverse I includes the Grand Prix)
    expect(at(h16("05 05 09 43"))[0]).toEqual([h16("05 05 09 43"), -8.9734, 15.5011, 4200]);
    expect(at(h16("06 04 54 51"))[0]![3]).toBe(15500);
    expect(a16.points.at(-1)).toEqual([h16("07 02 27 09"), -8.9729, 15.5037, 26600]);
    // the Grand Prix marks have no readout
    expect(at(h16("05 04 56 59"))).toEqual([]);
    for (let i = 1; i < a16.points.length; i++) {
      expect(a16.points[i]![0]).toBeGreaterThan(a16.points[i - 1]![0]!);
      expect(a16.points[i]![3]).toBeGreaterThanOrEqual(a16.points[i - 1]![3]!);
    }
  });
});
