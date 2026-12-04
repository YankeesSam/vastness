import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { equatorialFromEcliptic } from "./frames";
import { AU_KM } from "./constants";
import type { Ephemeris, EvalStatus } from "./ephem/ephemeris";
import {
  BLACK_HOLES,
  blackHoleLabel,
  isNeighbourId,
  limbDarkening,
  LIMB_U,
  LY_PC,
  NEIGHBOURS,
  neighbourById,
  neighbourLabel,
  neighbourLuminosity,
  neighbourObjects,
  neighbourPosition,
  neighbourRadiusKm,
  withNeighbours,
  type Neighbour,
} from "./neighbours";
import { PC_KM } from "./sky/gaia";

// T-130 (VN-EXT-026): named stars of the neighbourhood, from SIMBAD.

/** The SIMBAD rows recorded when data/neighbours.json was made (testdata/simbad/neighbours.csv). */
function recorded(): Map<string, string[]> {
  const lines = readFileSync(new URL("../../testdata/simbad/neighbours.csv", import.meta.url), "utf8")
    .trim()
    .split("\n");
  const out = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const cells = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
    out.set(cells[0]!, cells);
  }
  return out;
}

describe("named neighbour stars (VN-EXT-026)", () => {
  it("VN-EXT-026: every entry is a recorded SIMBAD row, unchanged, with one name each", () => {
    const rows = recorded();
    expect(NEIGHBOURS.length + BLACK_HOLES.length).toBe(rows.size);
    expect(new Set(NEIGHBOURS.map((s) => s.name)).size).toBe(NEIGHBOURS.length);
    for (const s of NEIGHBOURS) {
      const r = rows.get(s.simbad);
      expect(r, s.simbad).toBeDefined();
      expect(s.raDeg).toBe(Number(r![2]));
      expect(s.decDeg).toBe(Number(r![3]));
      expect(s.plxMas).toBe(Number(r![4]));
      expect(s.plxMas).toBeGreaterThan(20); // within the 50 pc of the Gaia neighbourhood (VN-EXT-020)
    }
  });

  it("VN-EXT-026: Proxima Centauri is 4.25 ly (1.30 pc) away, toward its catalogue direction", () => {
    const p = NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!;
    const v = neighbourPosition(p, new Float64Array(3));
    const km = Math.hypot(v[0]!, v[1]!, v[2]!);
    // Gaia DR3 parallax 768.0665 mas: 1.30197 pc, 4.2465 ly
    expect(km / PC_KM).toBeCloseTo(1.30197, 5);
    expect((km / PC_KM) * LY_PC).toBeCloseTo(4.2465, 3);
    const eq = equatorialFromEcliptic(v);
    const ra = ((Math.atan2(eq[1]!, eq[0]!) * 180) / Math.PI + 360) % 360;
    const dec = (Math.asin(eq[2]! / km) * 180) / Math.PI;
    expect(ra).toBeCloseTo(217.42894, 4);
    expect(dec).toBeCloseTo(-62.67949, 4);
  });

  it("VN-EXT-026: labels give the distance in light-years and parsecs", () => {
    const by = (n: string) => NEIGHBOURS.find((s) => s.name === n)!;
    expect(neighbourLabel(by("Proxima Centauri"))).toBe("Proxima Centauri · 4.25 ly (1.30 pc)");
    expect(neighbourLabel(by("Sirius"))).toBe("Sirius · 8.60 ly (2.64 pc)");
    expect(neighbourLabel(by("Aldebaran"))).toBe("Aldebaran · 66.6 ly (20.4 pc)");
  });

  it("VN-EXT-026: nearest first", () => {
    const d = NEIGHBOURS.map((s) => 1 / s.plxMas);
    expect(NEIGHBOURS[0]!.name).toBe("Proxima Centauri");
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it("VN-EXT-027: Gaia BH1 is the recorded Gaia DR3 source, 483 pc away", () => {
    const rows = recorded();
    expect(BLACK_HOLES.map((b) => b.name)).toEqual(["Gaia BH1"]);
    const bh = BLACK_HOLES[0]!;
    // Gaia DR3 4373465352415301632 is Gaia BH1 (El-Badry et al. 2023, MNRAS 518, 1057: 480 +/- 4 pc)
    const r = rows.get(bh.simbad)!;
    expect([bh.raDeg, bh.decDeg, bh.plxMas]).toEqual([Number(r[2]), Number(r[3]), Number(r[4])]);
    const v = neighbourPosition(bh, new Float64Array(3));
    const pc = Math.hypot(v[0]!, v[1]!, v[2]!) / PC_KM;
    expect(Math.abs(pc - 480)).toBeLessThan(10);
    expect(blackHoleLabel(bh)).toBe("Gaia BH1 · black hole · 1,580 ly (483 pc)");
  });
});

// T-144 (VN-EXT-032): selectable neighbour stars with their published sizes and temperatures.
describe("neighbour stars as objects (VN-EXT-032)", () => {
  const by = (n: string) => [...NEIGHBOURS, ...BLACK_HOLES].find((s) => s.name === n)!;

  it("VN-EXT-032: radius from the measured angular diameter and the parallax agrees with the published radii", () => {
    // Alpha Centauri A 1.2234 +/- 0.0053 Rsun, B 0.8632 +/- 0.0037 Rsun (Kervella et al. 2017, A&A 597, A137);
    // Arcturus 25.4 +/- 0.2 Rsun (Ramirez & Allende Prieto 2011, ApJ 743, 135); Proxima 0.141 +/- 0.007 Rsun
    // (Demory et al. 2009, A&A 505, 205)
    const rsun = (n: string) => neighbourRadiusKm(by(n))! / 695_700;
    expect(Math.abs(rsun("Alpha Centauri A") / 1.2234 - 1)).toBeLessThan(0.02);
    expect(Math.abs(rsun("Alpha Centauri B") / 0.8632 - 1)).toBeLessThan(0.02);
    expect(Math.abs(rsun("Arcturus") / 25.4 - 1)).toBeLessThan(0.02);
    expect(Math.abs(rsun("Proxima Centauri") / 0.141 - 1)).toBeLessThan(0.06);
    // theta / (2 parallax) is the radius in AU
    const s = by("Sirius");
    expect(neighbourRadiusKm(s)).toBeCloseTo((s.diameter!.ldMas / (2 * s.plxMas)) * AU_KM, 3);
    expect(neighbourRadiusKm(by("Luhman 16"))).toBeNull();
  });

  it("VN-EXT-032: luminosity from radius and temperature (Stefan-Boltzmann, IAU 2015 nominal Sun)", () => {
    const sun: Neighbour = { ...by("Alpha Centauri A"), plxMas: 1000, teff: { k: 5772, n: 1 } };
    // a star of the Sun's radius at parallax 1000 mas: R in AU = theta / (2 parallax), both in mas
    const thetaMas = (2 * 695_700 * 1000) / AU_KM;
    const one = { ...sun, diameter: { ldMas: thetaMas, errMas: 0, band: "V", bibcode: "x" } };
    expect(neighbourLuminosity(one)).toBeCloseTo(1, 9);
    expect(neighbourLuminosity({ ...one, teff: { k: 2 * 5772, n: 1 } })).toBeCloseTo(16, 9);
    // Alpha Centauri A: 1.5059 +/- 0.0019 Lsun (Kervella et al. 2017)
    expect(Math.abs(neighbourLuminosity(by("Alpha Centauri A"))! / 1.5059 - 1)).toBeLessThan(0.05);
    expect(neighbourLuminosity(by("Teegarden's Star"))).toBeNull();
  });

  it("VN-EXT-032: each star and the black hole is a catalog object of its own, with a stable id", () => {
    const objs = neighbourObjects();
    expect(objs.length).toBe(NEIGHBOURS.length + BLACK_HOLES.length);
    expect(new Set(objs.map((o) => o.id)).size).toBe(objs.length);
    for (const o of objs) {
      expect(isNeighbourId(o.id)).toBe(true);
      expect(o.type).toBe("neighbour");
      expect(o.parent).toBe(10);
      expect(o.sources.length).toBeGreaterThan(0);
    }
    const prox = objs.find((o) => o.name === "Proxima Centauri")!;
    expect(prox.id).toBe(9_000_001);
    expect(prox.aliases).toContain("NAME Proxima Centauri");
    expect(neighbourById(prox.id)!.name).toBe("Proxima Centauri");
    expect(isNeighbourId(399)).toBe(false);
  });

  it("VN-EXT-032: the ephemeris places each at its distance from the Sun, moving with it", () => {
    const sun = [1e6, 2e6, -3e5, 1, 2, 3];
    const base: Ephemeris = {
      ids: [10, 399],
      has: (id) => id === 10 || id === 399,
      name: (id) => String(id),
      center: () => null,
      coverage: () => ({ start: -1e9, end: 1e9 }),
      chunksAt: () => [],
      load: () => Promise.resolve(),
      relativeState: () => "outside" as EvalStatus,
      state: (id, _t, out, o = 0) => {
        if (id !== 10) return "outside";
        for (let k = 0; k < 6; k++) out[o + k] = sun[k]!;
        return "ok";
      },
      peek: (id, t, out, o) => base.state(id, t, out, o),
      illustrativeEdge: () => undefined,
      illustrative: () => "outside" as EvalStatus,
    };
    let loaded: readonly number[] | undefined;
    base.load = (_t, ids) => {
      loaded = ids;
      return Promise.resolve();
    };
    const eph = withNeighbours(base);
    const p = by("Proxima Centauri");
    expect(eph.has(p.id)).toBe(true);
    expect(eph.ids).toContain(p.id);
    expect(eph.name(p.id)).toBe("Proxima Centauri");
    expect(eph.center(p.id)).toBe(10);
    const out = new Float64Array(6);
    expect(eph.state(p.id, 0, out)).toBe("ok");
    const at = neighbourPosition(p, new Float64Array(3));
    for (let k = 0; k < 3; k++) expect(out[k]).toBe(sun[k]! + at[k]!);
    for (let k = 3; k < 6; k++) expect(out[k]).toBe(sun[k]!);
    expect(eph.relativeState(p.id, 0, out)).toBe("ok");
    expect([out[0], out[1], out[2]]).toEqual([at[0], at[1], at[2]]);
    void eph.load(0, [p.id, 399]);
    expect(loaded).toEqual([399, 10]);
    expect(eph.illustrative(p.id, 0, out)).toBe("outside");
    // everything else passes through
    expect(eph.state(10, 0, out)).toBe("ok");
    expect(eph.has(301)).toBe(false);
  });
});

describe("star spheres (VN-EXT-032)", () => {
  it("VN-EXT-032: linear limb darkening, full brightness at the centre, 1 - u at the limb", () => {
    expect(limbDarkening(1)).toBe(1);
    expect(limbDarkening(0)).toBeCloseTo(1 - LIMB_U, 12);
    expect(limbDarkening(0.5)).toBeCloseTo(1 - LIMB_U / 2, 12);
    expect(limbDarkening(-0.2)).toBeCloseTo(1 - LIMB_U, 12);
    expect(limbDarkening(0.5, 0)).toBe(1);
  });
});
