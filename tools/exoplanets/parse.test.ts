import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  crossMatch,
  EXOHOST_ID_BASE,
  matchStar,
  parseHosts,
  QUERY,
  separationArcmin,
  tapUrl,
  type CatalogueStar,
} from "./parse";

// T-108 (VN-EXT-014): NASA Exoplanet Archive hosts cross-matched to the stars the app draws. The answer is a recorded
// excerpt of the real one (testdata/exoplanets/pscomppars.json: 51 Peg, ups And, eps Eri, tau Cet, Proxima Cen, TRAPPIST-1).

const rows = readFileSync(new URL("../../testdata/exoplanets/pscomppars.json", import.meta.url), "utf8");
const neighboursFile = JSON.parse(readFileSync(new URL("../../data/neighbours.json", import.meta.url), "utf8")) as {
  stars: { id: number; name: string; raDeg: number; decDeg: number; vmag?: number }[];
};
const NEIGHBOURS: CatalogueStar[] = neighboursFile.stars.map((s) => ({
  key: s.id,
  raDeg: s.raDeg,
  decDeg: s.decDeg,
  vmag: s.vmag ?? null,
}));
// Yale Bright Star Catalogue, 5th rev. ed. (HEASARC heasarc_bsc5p): HR, J2000 RA and Dec, V
const BSC: CatalogueStar[] = [
  { key: 458, raDeg: 24.1992, decDeg: 41.4056, vmag: 4.09 }, // ups And
  { key: 509, raDeg: 26.0171, decDeg: -15.9375, vmag: 3.5 }, // tau Cet
  { key: 1084, raDeg: 53.2325, decDeg: -9.4583, vmag: 3.73 }, // eps Eri
  { key: 8729, raDeg: 344.3662, decDeg: 20.7689, vmag: 5.49 }, // 51 Peg
];

describe("exoplanet hosts (VN-EXT-014)", () => {
  it("VN-EXT-014: one TAP query on pscomppars, as JSON", () => {
    expect(QUERY).toMatch(/from pscomppars where/);
    const url = new URL(tapUrl());
    expect(url.origin + url.pathname).toBe("https://exoplanetarchive.ipac.caltech.edu/TAP/sync");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("query")).toBe(QUERY);
  });

  it("VN-EXT-014: rows grouped into hosts with their planets by period, with period, size, year and method", () => {
    const hosts = parseHosts(rows);
    expect(hosts.map((h) => h.name)).toEqual(["51 Peg", "Proxima Cen", "TRAPPIST-1", "eps Eri", "tau Cet", "ups And"]);
    const peg = hosts.find((h) => h.name === "51 Peg")!;
    expect(peg.hd).toBe("HD 217014");
    expect(peg.planets).toHaveLength(1);
    const b = peg.planets[0]!;
    // Mayor & Queloz 1995: 4.23 days, the first planet found around a Sun-like star
    expect(b).toMatchObject({ name: "51 Peg b", year: 1995, method: "Radial Velocity" });
    expect(b.periodDays!).toBeCloseTo(4.231, 2);
    expect(b.massEarth).not.toBeNull();
    const ups = hosts.find((h) => h.name === "ups And")!;
    const periods = ups.planets.map((p) => p.periodDays!);
    expect([...periods].sort((x, y) => x - y)).toEqual(periods);
    expect(ups.planets[0]!.name).toBe("ups And b");
  });

  it("VN-EXT-038: semi-major axis and eccentricity carried for orbits to scale", () => {
    const t = parseHosts(rows).find((h) => h.name === "TRAPPIST-1")!;
    expect(t.planets).toHaveLength(7);
    // Agol et al. 2021 (PSJ 2, 1): TRAPPIST-1 b, a = 0.01154 AU, nearly circular
    expect(t.planets[0]).toMatchObject({ name: "TRAPPIST-1 b", aAu: 0.01154 });
    expect(t.planets[0]!.ecc!).toBeLessThan(0.02);
    expect(QUERY).toMatch(/pl_orbsmax,pl_orbeccen/);
  });

  it("VN-EXT-014: a malformed answer is refused with what came back", () => {
    expect(() => parseHosts('{"error":"bad query"}')).toThrow(/bad query/);
    expect(() => parseHosts('[{"pl_name":"x b"}]')).toThrow(/incomplete row/);
  });

  it("VN-EXT-014: named neighbours match first, then the Bright Star Catalogue; ids from HR numbers", () => {
    const out = crossMatch(parseHosts(rows), NEIGHBOURS, BSC, "2026-12-04");
    const id = (name: string) => String(neighboursFile.stars.find((s) => s.name === name)!.id);
    expect(Object.keys(out.neighbours).sort()).toEqual(
      [id("Proxima Centauri"), id("Epsilon Eridani"), id("Tau Ceti"), id("TRAPPIST-1")].sort(),
    );
    expect(out.neighbours[id("Proxima Centauri")]!.planets.map((p) => p.name).sort()).toEqual([
      "Proxima Cen b",
      "Proxima Cen d",
    ]);
    expect(out.hosts.map((h) => [h.name, h.hr, h.id])).toEqual([
      ["ups And", 458, EXOHOST_ID_BASE + 458],
      ["51 Peg", 8729, EXOHOST_ID_BASE + 8729],
    ]);
    expect(out.retrieved).toBe("2026-12-04");
  });

  it("VN-EXT-014: a star too far away on the sky, or of another brightness, is not a match", () => {
    const peg = parseHosts(rows).find((h) => h.name === "51 Peg")!;
    expect(separationArcmin(0, 0, 0, 1)).toBeCloseTo(60, 9);
    expect(separationArcmin(10, 60, 12, 60)).toBeCloseTo(60, 0); // 2 deg of RA at dec 60 is about 1 deg
    expect(matchStar(peg, [{ key: 1, raDeg: peg.raDeg, decDeg: peg.decDeg + 0.05, vmag: 5.5 }])).toBeNull();
    expect(matchStar(peg, [{ key: 1, raDeg: peg.raDeg, decDeg: peg.decDeg, vmag: 7.5 }])).toBeNull();
    expect(matchStar(peg, [{ key: 1, raDeg: peg.raDeg, decDeg: peg.decDeg + 0.02, vmag: 5.5 }])?.key).toBe(1);
  });
});
