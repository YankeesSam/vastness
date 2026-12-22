import { describe, expect, it } from "vitest";
import {
  archiveUrl,
  discoveryText,
  EXO_HOSTS,
  exoHostLabel,
  exoHostObjects,
  isExoHostId,
  periodText,
  planetsOf,
  sizeText,
  type Planet,
} from "./exoplanets";
import { zoneLabel } from "./habitable";
import { exoSystem, orbitLabel, systemDistanceKm } from "./exosystem";
import { NEIGHBOURS, neighbourById, neighbourPc, withNeighbours } from "./neighbours";
import type { Ephemeris } from "./ephem/ephemeris";
import { PC_KM } from "./sky/gaia";

// T-108 (VN-EXT-014): exoplanet hosts from the NASA Exoplanet Archive (data/exoplanets.json, tools/exoplanets).

const byName = (n: string) => EXO_HOSTS.find((s) => s.name === n)!;

describe("exoplanet hosts (VN-EXT-014)", () => {
  it("VN-EXT-014: 51 Peg is a star-field host with its 1995 planet, id from its HR number (8729)", () => {
    const peg = byName("51 Peg");
    expect(peg.id).toBe(9_108_729);
    expect(isExoHostId(peg.id)).toBe(true);
    expect(isExoHostId(9_000_001)).toBe(false);
    const p = planetsOf(peg.id)!;
    expect(p.planets.map((x) => x.name)).toEqual(["51 Peg b"]);
    expect(p.planets[0]!.year).toBe(1995);
    // 15.5 pc (Gaia DR3 parallax 64.7 mas)
    expect(Math.abs(neighbourPc(peg) - 15.5)).toBeLessThan(0.2);
    expect(neighbourById(peg.id)).toBe(peg);
  });

  it("VN-EXT-014: named neighbours carry their planets (Proxima b and d), and are not duplicated as hosts", () => {
    const prox = NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!;
    expect(planetsOf(prox.id)!.planets.map((x) => x.name)).toEqual(["Proxima Cen d", "Proxima Cen b"]);
    const neighbourNames = new Set(NEIGHBOURS.map((s) => s.name));
    for (const h of EXO_HOSTS) expect(neighbourNames.has(h.name)).toBe(false);
    expect(EXO_HOSTS.some((h) => h.name === "eps Eri" || h.name === "Proxima Cen")).toBe(false);
  });

  it("VN-EXT-014: every star-field host has planets, a distance and a unique id; enough to mark the sky", () => {
    expect(EXO_HOSTS.length).toBeGreaterThan(100);
    expect(new Set(EXO_HOSTS.map((h) => h.id)).size).toBe(EXO_HOSTS.length);
    for (const h of EXO_HOSTS) {
      expect(planetsOf(h.id)!.planets.length).toBeGreaterThan(0);
      expect(h.plxMas).toBeGreaterThan(0);
      expect(h.vmag ?? 0).toBeLessThanOrEqual(7.5);
    }
  });

  it("VN-EXT-014: hosts are catalog objects with the archive linked, placed at their distance", () => {
    const objs = exoHostObjects();
    expect(objs.length).toBe(EXO_HOSTS.length);
    const peg = objs.find((o) => o.name === "51 Peg")!;
    expect(peg.aliases).toEqual(expect.arrayContaining(["HD 217014", "HR 8729"]));
    expect(peg.sources[0]!.url).toBe(archiveUrl("51 Peg"));
    expect(archiveUrl("51 Peg")).toBe("https://exoplanetarchive.ipac.caltech.edu/overview/51%20Peg");
    const fake = {
      ids: [10],
      has: (id: number) => id === 10,
      name: () => "Sun",
      center: () => 0,
      coverage: () => ({ start: -1e9, end: 1e9 }),
      chunksAt: () => [],
      load: async () => {},
      relativeState: () => "ok" as const,
      state: (_id: number, _t: number, out: Float64Array, o = 0) => {
        out.fill(0, o, o + 6);
        return "ok" as const;
      },
      peek: (_id: number, _t: number, out: Float64Array, o = 0) => {
        out.fill(0, o, o + 6);
        return "ok" as const;
      },
      illustrativeEdge: () => undefined,
      illustrative: () => "outside" as const,
    } as unknown as Ephemeris;
    const eph = withNeighbours(fake);
    const out = new Float64Array(6);
    expect(eph.state(peg.id, 0, out)).toBe("ok");
    expect(Math.hypot(out[0]!, out[1]!, out[2]!) / PC_KM).toBeCloseTo(neighbourPc(byName("51 Peg")), 6);
  });

  it("VN-EXT-014: planets told by period, size or mass as measured, discovery year and method", () => {
    const rv: Planet = {
      name: "x",
      periodDays: 4.2308,
      aAu: null,
      ecc: null,
      radiusEarth: 21,
      massEarth: 150,
      massKind: "msini",
      year: 1995,
      method: "Radial Velocity",
    };
    const tr: Planet = {
      name: "y",
      periodDays: 1.51,
      aAu: null,
      ecc: null,
      radiusEarth: 1.12,
      massEarth: 1.4,
      massKind: "mass",
      year: 2016,
      method: "Transit",
    };
    expect(periodText(4.2308)).toBe("4.23 days");
    expect(periodText(4332)).toBe("11.9 years");
    expect(periodText(null)).toBeNull();
    expect(sizeText(rv)).toBe("at least 0.472 Jupiter masses");
    expect(sizeText(tr)).toBe("1.12 Earth radii");
    expect(sizeText({ ...rv, method: "Imaging", massEarth: 10, massKind: "mass" })).toBe("10 Earth masses");
    expect(sizeText({ ...rv, massKind: "mass" })).toBe("0.472 Jupiter masses"); // inclination known: a mass
    expect(sizeText({ ...rv, massKind: "estimate" })).toBeNull(); // from a mass-radius relation: not shown
    expect(sizeText({ ...rv, massEarth: null, radiusEarth: null })).toBeNull();
    expect(discoveryText(rv)).toBe("Found 1995 by radial velocity");
    expect(exoHostLabel(byName("51 Peg"))).toBe("51 Peg · 1 planet");
  });
});

describe("exoplanet systems to scale (VN-EXT-038)", () => {
  const trappist = NEIGHBOURS.find((s) => s.name === "TRAPPIST-1")!;

  it("VN-EXT-038: TRAPPIST-1's seven orbits from the archive's semi-major axes, innermost first", () => {
    const sys = exoSystem(trappist)!;
    expect(sys.host).toBe("TRAPPIST-1");
    expect(sys.orbits.map((o) => o.name)).toEqual("bcdefgh".split("").map((x) => `TRAPPIST-1 ${x}`));
    // Agol et al. 2021 (PSJ 2, 1), Table 2: a = 0.01154 AU (b) to 0.06189 AU (h)
    expect(sys.orbits[0]!.aAu).toBeCloseTo(0.01154, 5);
    expect(sys.orbits[6]!.aAu).toBeCloseTo(0.06189, 5);
    // the whole system fits a 50 degree view (half angle 25 degrees)
    expect((sys.extentAu * 149_597_870.7) / systemDistanceKm(sys)).toBeLessThan(Math.tan((25 * Math.PI) / 180));
    expect(orbitLabel(sys.orbits[3]!)).toBe("TRAPPIST-1 e · 0.0293 AU");
  });

  it("VN-EXT-038: TRAPPIST-1's zone holds e, f and g, not d or h (Gillon et al. 2017)", () => {
    const sys = exoSystem(trappist)!;
    const z = sys.zone!;
    const inZone = sys.orbits.filter((o) => o.aAu >= z.innerAu && o.aAu <= z.outerAu).map((o) => o.name.slice(-1));
    expect(inZone).toEqual(["e", "f", "g"]);
    expect(zoneLabel(z)).toBe("Habitable zone 0.024–0.048 AU (extrapolated)");
    expect(z.outsideFit).toBe(true); // 2475 K, below the fits' 2600 K
  });

  it("VN-EXT-038: the inner solar system beside it, at the same scale and clear of it", () => {
    const sys = exoSystem(trappist)!;
    expect(sys.compare.map((o) => o.name)).toEqual(["Mercury", "Venus", "Earth", "Mars"]);
    expect(sys.compare[0]!.aAu).toBeCloseTo(0.387, 3);
    // the whole system fits inside Mercury's orbit
    expect(sys.extentAu).toBeLessThan(sys.compare[0]!.aAu);
    expect(sys.offsetAu).toBeGreaterThan(sys.extentAu + sys.compare[3]!.aAu);
  });

  it("VN-EXT-038: Proxima Centauri's two planets; a wide system brings the outer planets into the comparison", () => {
    const prox = exoSystem(NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!)!;
    expect(prox.orbits.map((o) => o.name)).toEqual(["Proxima Cen d", "Proxima Cen b"]);
    expect(prox.zone).not.toBeNull();
    // eps Eridani b, a = 3.5 AU (Mawet et al. 2019): Jupiter's orbit joins Mercury to Mars
    const epsEri = exoSystem(NEIGHBOURS.find((s) => s.name === "Epsilon Eridani")!)!;
    expect(epsEri.extentAu).toBeGreaterThan(3);
    expect(epsEri.compare.map((o) => o.name)).toEqual(["Mercury", "Venus", "Earth", "Mars", "Jupiter"]);
  });

  it("VN-EXT-038: a star without planets has no system", () => {
    const sun = { ...trappist, id: 9_000_999 };
    expect(exoSystem(sun)).toBeNull();
  });
});
