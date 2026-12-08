import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import raw from "../../data/neighbours.json";
import { parseOrbits } from "./orb6";
import { chooseDiameter, chooseTeff, MATCH_ARCSEC, parseJmdc, parseTeff, teffUrl, type JmdcRow } from "./parse";

// T-144 (VN-EXT-032): the neighbour stars' diameters and temperatures, by the rule in parse.ts, from the answers
// recorded in testdata/neighbours (no network here).

const read = (p: string): string => readFileSync(new URL(`../../testdata/neighbours/${p}`, import.meta.url), "utf8");

interface Entry {
  name: string;
  simbad: string;
  diameter?: unknown;
  teff?: unknown;
}

const row = (o: Partial<JmdcRow>): JmdcRow => ({
  r: 0,
  id: "HD1",
  ld: 1,
  eld: 0.1,
  band: "K",
  method: 1,
  bibcode: "2010A&A...1..1A",
  ...o,
});

describe("neighbour star physical data (VN-EXT-032)", () => {
  it("VN-EXT-032: data/neighbours.json holds what the rule gives on the recorded answers", () => {
    const jmdc = JSON.parse(read("jmdc.json")) as Record<string, string[]>;
    const teff = parseTeff(read("teff.csv"));
    const all = [...raw.stars, ...raw.blackHoles] as Entry[];
    for (const s of all) {
      expect(jmdc[s.simbad], s.name).toBeDefined();
      expect(s.diameter ?? null, s.name).toEqual(chooseDiameter(parseJmdc(jmdc[s.simbad]!.join("\n"))));
      expect(s.teff ?? null, s.name).toEqual(chooseTeff(teff, s.simbad));
    }
    // most have both; the brown dwarfs and a few faint or blended ones have no measured diameter
    expect(all.filter((s) => s.diameter).length).toBeGreaterThanOrEqual(25);
    expect(all.filter((s) => s.teff).length).toBeGreaterThanOrEqual(30);
  });

  it("VN-EXT-032: Proxima's diameter is the VLTI measurement (Segransan et al. 2003)", () => {
    const p = raw.stars.find((s) => s.name === "Proxima Centauri") as Entry;
    expect(p.diameter).toEqual({ ldMas: 1.044, errMas: 0.08, band: "K'", bibcode: "2003A&A...397L...5S" });
  });

  it("VN-EXT-032: the diameter is the nearest source's direct measurement with the smallest relative error", () => {
    expect(chooseDiameter([])).toBeNull();
    // too far from the position
    expect(chooseDiameter([row({ r: MATCH_ARCSEC + 0.1 })])).toBeNull();
    // a companion's rows (another ID1, further away) are not taken
    expect(chooseDiameter([row({ r: 5, id: "B", ld: 9, eld: 0.001 }), row({ r: 0.1, ld: 2, eld: 0.2 })])!.ldMas).toBe(
      2,
    );
    const best = chooseDiameter([
      row({ ld: 2, eld: 0.1 }),
      row({ ld: 2.1, eld: 0.02, bibcode: "2012ApJ...1..1B" }),
      row({ ld: 2.2, eld: 0.001, method: 3 }), // lunar occultation: not taken
      row({ ld: NaN, eld: 0.001 }), // uniform disc only
    ]);
    expect(best).toEqual({ ldMas: 2.1, errMas: 0.02, band: "K", bibcode: "2012ApJ...1..1B" });
  });

  it("VN-EXT-032: the temperature is the median of the values since 2000", () => {
    const rows = [
      { id: "A", teff: 9000, bibcode: "1966ApJ...1..1A" },
      { id: "A", teff: 5000, bibcode: "2001ApJ...1..1A" },
      { id: "A", teff: 5100, bibcode: "2010ApJ...1..1A" },
      { id: "A", teff: 5301, bibcode: "2020ApJ...1..1A" },
      { id: "A", teff: 5400, bibcode: "2021ApJ...1..1A" },
      { id: "B", teff: 3000, bibcode: "2021ApJ...1..1A" },
    ];
    expect(chooseTeff(rows, "A")).toEqual({ k: 5201, n: 4 });
    expect(chooseTeff(rows, "B")).toEqual({ k: 3000, n: 1 });
    expect(chooseTeff(rows, "C")).toBeNull();
  });

  it("VN-EXT-032: the SIMBAD query quotes identifiers with apostrophes", () => {
    const q = new URL(teffUrl(["NAME Barnard's star"])).searchParams.get("QUERY")!;
    expect(q).toContain("'NAME Barnard''s star'");
  });

  it("VN-EXT-032: each companion drawn by its orbit carries the recorded ORB6 elements, grade 4 or better", () => {
    const orbits = parseOrbits(read("orb6orbits.txt"));
    const withOrbit = (raw.stars as { name: string; orbit?: { wds: string; pair: string; grade: number } }[]).filter(
      (s) => s.orbit,
    );
    expect(withOrbit.map((s) => s.name).sort()).toEqual([
      "61 Cygni B",
      "Alpha Centauri B",
      "Castor B",
      "Luhman 16 B",
      "Procyon B",
      "Sirius B",
    ]);
    for (const s of withOrbit) {
      const o = orbits.find((x) => x.wds === s.orbit!.wds && x.pair === s.orbit!.pair);
      expect(o, s.name).toBeDefined();
      const { raDeg: _ra, decDeg: _dec, ...elements } = o!;
      expect(s.orbit, s.name).toEqual(elements);
      expect(s.orbit!.grade, s.name).toBeLessThanOrEqual(4);
    }
  });
});
