import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDsn, parseXml } from "./parse";

const fixture = (name: string): string => readFileSync(new URL(`../../testdata/dsn/${name}`, import.meta.url), "utf8");
const meta = { retrieved: "2026-12-02", source: "https://eyes.nasa.gov/dsn/data/dsn.xml", credit: "DSN Now" };

describe("DSN Now snapshot (T-110)", () => {
  it("parses flat XML elements with attributes, nesting and entities", () => {
    const els = parseXml('<a x="1"><b y="&amp;2"/><c>t</c></a>');
    expect(els.map((e) => [e.name, e.depth, e.attrs])).toEqual([
      ["a", 0, { x: "1" }],
      ["b", 1, { y: "&2" }],
      ["c", 1, {}],
    ]);
  });

  it("VN-EXT-012: the three complexes with their places, and the snapshot instant", () => {
    const f = buildDsn(fixture("dsn.xml"), fixture("config.xml"), meta);
    expect(f.time).toBe("2026-12-02T16:21:51Z"); // timestamp 1796228511000 ms
    expect(f.complexes.map((c) => c.name)).toEqual(["Canberra", "Goldstone", "Madrid"]);
    const madrid = f.complexes.find((c) => c.id === "mdscc")!;
    expect(madrid.lat).toBeCloseTo(40.2413554, 7);
    expect(madrid.lon).toBeCloseTo(-4.2480085, 7);
    expect(f.dishes.length).toBe(15);
    expect(f.dishes.filter((d) => d.complex === "cdscc").map((d) => d.id)).toEqual([
      "DSS34",
      "DSS35",
      "DSS36",
      "DSS43",
    ]);
  });

  it("VN-EXT-012: each dish's targets as Horizons IDs with names, range, round-trip light-time and link rates", () => {
    const f = buildDsn(fixture("dsn.xml"), fixture("config.xml"), meta);
    const dss63 = f.dishes.find((d) => d.id === "DSS63")!;
    expect(dss63).toMatchObject({ name: "DSS 63", type: "70M", complex: "mdscc", azimuth: 254, elevation: 35 });
    expect(dss63.links).toEqual([
      {
        craft: -31,
        code: "VGR1",
        name: "Voyager 1",
        rangeKm: 25_900_000_000,
        rtltS: 173_000,
        down: { bps: 40, band: "X" },
      },
    ]);
    // uplink carrying commands, downlink at 152.8 kb/s
    const dss43 = f.dishes.find((d) => d.id === "DSS43")!;
    expect(dss43.links[0]).toMatchObject({
      craft: -61,
      name: "Juno",
      up: { bps: 0, band: "X" },
      down: { bps: 152_800 },
    });
    // two spacecraft on one dish (multiple spacecraft per aperture), inactive signals left out
    const dss36 = f.dishes.find((d) => d.id === "DSS36")!;
    expect(dss36.links.map((l) => l.code)).toEqual(["M01O", "MRO"]);
    expect(dss36.links[0]!.down).toBeUndefined();
    expect(dss36.links[1]!.down).toEqual({ bps: 3_000_000, band: "X" });
    // "DSN" (id 99) is the network itself (maintenance, upgrades): the dish is listed with no link
    const dss14 = f.dishes.find((d) => d.id === "DSS14")!;
    expect(dss14.activity).toBe("Engineering Upgrades");
    expect(dss14.links).toEqual([]);
    // no range given (-1): left out rather than shown as a number
    const imap = f.dishes.find((d) => d.id === "DSS23")!.links[0]!;
    expect(imap.rangeKm).toBeUndefined();
    expect(imap.rtltS).toBeUndefined();
  });

  it("refuses a file that is not DSN Now", () => {
    expect(() => buildDsn("<html></html>", fixture("config.xml"), meta)).toThrow(/DSN Now/);
  });
});
