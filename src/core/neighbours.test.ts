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
  companionsOf,
  neighbourPc,
  neighbourPosition,
  neighbourRadiusKm,
  withNeighbours,
  type Neighbour,
} from "./neighbours";
import { PC_KM } from "./sky/gaia";

// T-130 (VN-EXT-026): named stars of the neighbourhood, from SIMBAD.

/**
 * The SIMBAD rows recorded when data/neighbours.json was made (testdata/simbad/neighbours.csv) and when the companions
 * were added (T-181, testdata/simbad/components.csv).
 */
function recorded(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const f of ["neighbours.csv", "components.csv"]) {
    const lines = readFileSync(new URL(`../../testdata/simbad/${f}`, import.meta.url), "utf8")
      .trim()
      .split("\n");
    for (const line of lines.slice(1)) {
      const cells = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
      out.set(cells[0]!, cells);
    }
  }
  return out;
}

describe("named neighbour stars (VN-EXT-026)", () => {
  it("VN-EXT-026: every entry is a recorded SIMBAD row, unchanged, with one name each", () => {
    const rows = recorded();
    // T-195: the components SIMBAD has no entry for (Capella Ab, Epsilon Indi Bb) share their system's row
    expect(new Set([...NEIGHBOURS, ...BLACK_HOLES].map((s) => s.simbad)).size).toBe(rows.size);
    expect(new Set(NEIGHBOURS.map((s) => s.name)).size).toBe(NEIGHBOURS.length);
    for (const s of NEIGHBOURS) {
      const r = rows.get(s.simbad);
      expect(r, s.simbad).toBeDefined();
      expect(s.raDeg).toBe(Number(r![2]));
      expect(s.decDeg).toBe(Number(r![3]));
      // T-181: a companion is put at its primary's distance (one system, one distance; Sirius B's own Gaia parallax,
      // 374.49 mas, against Sirius A's 379.21 from Hipparcos would put them 2,000 au apart along the line of sight)
      const prim = s.primary === undefined ? undefined : NEIGHBOURS.find((p) => p.id === s.primary);
      expect(s.plxMas).toBe(prim ? prim.plxMas : Number(r![4]));
      // T-195: at most two levels (Epsilon Indi Bb about Ba, a companion of Epsilon Indi A)
      const top = prim?.primary === undefined ? undefined : NEIGHBOURS.find((p) => p.id === prim.primary);
      if (top) expect(top.primary, s.name).toBeUndefined();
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

  // T-183: where no diameter has been measured, the radius a cited paper gives
  it("VN-EXT-032: radii from cited papers where JMDC has no diameter", () => {
    const papers: [string, number, number, string][] = [
      // Bond et al. 2017, ApJ 840, 70 (doi:10.3847/1538-4357/aa6af8), section 5: 0.008098 +/- 0.000046 Rsun
      ["Sirius B", 0.008098, 0.000046, "2017ApJ...840...70B"],
      // Bond et al. 2015, ApJ 813, 106 (doi:10.1088/0004-637X/813/2/106), section 6.2: 0.01232 +/- 0.00032 Rsun
      ["Procyon B", 0.01232, 0.00032, "2015ApJ...813..106B"],
      // Agol et al. 2021, PSJ 2, 1 (doi:10.3847/PSJ/abd022), Table 6: 0.1192 +/- 0.0013 Rsun
      ["TRAPPIST-1", 0.1192, 0.0013, "2021PSJ.....2....1A"],
      // Dreizler et al. 2024, A&A 684, A117 (doi:10.1051/0004-6361/202348033), Table 2 "this work": 0.120 +/- 0.012
      ["Teegarden's Star", 0.12, 0.012, "2024A&A...684A.117D"],
      // El-Badry et al. 2023, MNRAS 518, 1057 (doi:10.1093/mnras/stac3140), Table 1, the G star: 0.99 +/- 0.05 Rsun
      ["Gaia BH1", 0.99, 0.05, "2023MNRAS.518.1057E"],
    ];
    for (const [name, rsun, err, bibcode] of papers) {
      const s = by(name);
      expect(s.diameter, name).toBeUndefined();
      expect(s.radius, name).toEqual({ rsun, errRsun: err, bibcode });
      expect(neighbourRadiusKm(s), name).toBeCloseTo(rsun * 695_700, 6);
    }
    // a measured diameter wins over a paper's radius
    const a = by("Alpha Centauri A");
    expect(neighbourRadiusKm({ ...a, radius: { rsun: 5, errRsun: 1, bibcode: "x" } })).toBe(neighbourRadiusKm(a));
    // and the paper is among the sources
    const src = neighbourObjects().find((o) => o.name === "Sirius B")!.sources;
    expect(src.map((x) => x.title)).toContain("Radius: 2017ApJ...840...70B");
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
    expect(neighbourLuminosity(by("Luhman 16"))).toBeNull();
    // T-183: TRAPPIST-1 from the paper's radius and SIMBAD's median temperature (2475 K, against the paper's 2566 K):
    // within 20 percent of 0.000553 +/- 0.000019 Lsun (Ducrot et al. 2020, as quoted by Agol et al. 2021, Table 6)
    expect(Math.abs(neighbourLuminosity(by("TRAPPIST-1"))! / 0.000553 - 1)).toBeLessThan(0.2);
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

// T-182 (VN-EXT-032): binaries as their components where the separation shows.
describe("companions placed by their orbits (VN-EXT-032)", () => {
  const by = (n: string) => NEIGHBOURS.find((s) => s.name === n)!;
  const sunAtOrigin: Ephemeris = {
    ids: [10],
    has: (id) => id === 10,
    name: () => "Sun",
    center: () => 0,
    coverage: () => ({ start: -1e10, end: 1e10 }),
    chunksAt: () => [],
    load: () => Promise.resolve(),
    relativeState: () => "outside" as EvalStatus,
    state: (id, _t, out, o = 0) => {
      if (id !== 10) return "outside";
      out.fill(0, o, o + 6);
      return "ok";
    },
    peek: (id, t, out, o) => sunAtOrigin.state(id, t, out, o),
    illustrativeEdge: () => undefined,
    illustrative: () => "outside" as EvalStatus,
  };
  const DEG = Math.PI / 180;
  /** Position angle (deg, north through east) and separation (arcsec) of b from a, as seen from the Sun. */
  function paRho(a: Float64Array, b: Float64Array): [number, number] {
    const [ea, eb] = [equatorialFromEcliptic(a), equatorialFromEcliptic(b)];
    const ra = (v: Float64Array) => Math.atan2(v[1]!, v[0]!);
    const dec = (v: Float64Array) => Math.asin(v[2]! / Math.hypot(v[0]!, v[1]!, v[2]!));
    const [a1, d1, a2, d2] = [ra(ea), dec(ea), ra(eb), dec(eb)];
    const th = Math.atan2(
      Math.sin(a2 - a1) * Math.cos(d2),
      Math.cos(d1) * Math.sin(d2) - Math.sin(d1) * Math.cos(d2) * Math.cos(a2 - a1),
    );
    const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(a2 - a1);
    return [(th / DEG + 360) % 360, (Math.acos(Math.min(1, c)) / DEG) * 3600];
  }
  /** TDB seconds since J2000 of a Besselian epoch. */
  const tOfB = (b: number): number => ((b - 1900) * 365.242_198_781 + 2_415_020.313_52 - 2_451_545) * 86_400;
  /** ORB6's ephemeris gives theta for the equinox of date; back to 2000 (first order, as in tools/neighbours/orb6.test.ts). */
  const to2000 = (theta: number, raDeg: number, decDeg: number, b: number): number =>
    theta - (0.005_567 * Math.sin(raDeg * DEG) * (b - 2000)) / Math.cos(decDeg * DEG);

  it("VN-EXT-032: Sirius B and Alpha Centauri B sit at ORB6's position angle and separation on the date shown", () => {
    const eph = withNeighbours(sunAtOrigin);
    const [a, b] = [new Float64Array(6), new Float64Array(6)];
    // the catalogue's ephemeris (testdata/neighbours/orb6ephem.txt): Sirius AB, Alpha Cen AB at 2025.0 and 2029.0
    for (const [pn, cn, ra, dec, rows] of [
      [
        "Sirius",
        "Sirius B",
        101.2872,
        -16.7161,
        [
          [2025, 59.0, 11.256],
          [2029, 51.2, 10.648],
        ],
      ],
      // T-195: Capella Aa,Ab (Trr2015): about 56 mas, 0.74 au, round in 104 days
      [
        "Capella Aa",
        "Capella Ab",
        79.1723,
        45.998,
        [
          [2025, 252.4, 0.051],
          [2029, 238.8, 0.054],
        ],
      ],
      [
        "Alpha Centauri A",
        "Alpha Centauri B",
        219.9021,
        -60.834,
        [
          [2025, 9.2, 8.737],
          [2029, 18.6, 10.329],
        ],
      ],
    ] as const) {
      for (const [yr, theta, rho] of rows) {
        expect(eph.state(by(pn).id, tOfB(yr), a)).toBe("ok");
        expect(eph.state(by(cn).id, tOfB(yr), b)).toBe("ok");
        const [th, r] = paRho(a, b);
        expect(Math.abs(th - to2000(theta, ra, dec, yr)), `${cn} ${yr}`).toBeLessThan(0.06);
        expect(Math.abs(r - rho), `${cn} ${yr}`).toBeLessThan(0.002);
        // at the primary's distance
        expect(Math.hypot(b[0]!, b[1]!, b[2]!) / Math.hypot(a[0]!, a[1]!, a[2]!)).toBeCloseTo(1, 12);
      }
    }
    // it moves: Sirius B's position a year apart differs by about a degree of position angle
    eph.state(by("Sirius B").id, tOfB(2025), a);
    eph.state(by("Sirius B").id, tOfB(2026), b);
    expect(paRho(a, b)[1]).toBeGreaterThan(0.1);
  });

  // T-184: the companions line of the star panel
  it("VN-EXT-032: companions of a star, with position angle, separation and projected distance at the date", () => {
    const t = tOfB(2026);
    const sirius = companionsOf(by("Sirius"), t);
    expect(sirius.map((c) => c.star.name)).toEqual(["Sirius B"]);
    const [b] = sirius;
    // ORB6 (BdH2017) at 2026.0: 57.1 deg (equinox of date), 11.163 arcsec
    expect(Math.abs(b!.thetaDeg - to2000(57.1, 101.2872, -16.7161, 2026))).toBeLessThan(0.06);
    expect(Math.abs(b!.rhoArcsec - 11.163)).toBeLessThan(0.002);
    expect(b!.au).toBeCloseTo((b!.rhoArcsec * 1000) / 379.21, 9);
    expect(b!.orbit?.ref).toBe("BdH2017");
    // seen from the companion, the primary is the other way
    const back = companionsOf(by("Sirius B"), t);
    expect(back.map((c) => c.star.name)).toEqual(["Sirius"]);
    // (not exactly 180 deg apart: the meridians converge, by dRA sin(Dec), 0.0008 deg here)
    expect(Math.abs(back[0]!.thetaDeg - ((b!.thetaDeg + 180) % 360))).toBeLessThan(0.001);
    expect(back[0]!.rhoArcsec).toBeCloseTo(b!.rhoArcsec, 9);
    // Castor: B by its orbit, C (YY Gem) at its catalogue place, about 71 arcsec away (ORB6 STF1110AB,C: 69-71)
    const castor = companionsOf(by("Castor"), t);
    expect(castor.map((c) => c.star.name)).toEqual(["Castor B", "Castor C"]);
    expect(castor[1]!.orbit).toBeUndefined();
    expect(castor[1]!.rhoArcsec).toBeGreaterThan(68);
    expect(castor[1]!.rhoArcsec).toBeLessThan(73);
    // B and C from each other: siblings are listed too
    expect(companionsOf(by("Castor C"), t).map((c) => c.star.name)).toEqual(["Castor", "Castor B"]);
    expect(companionsOf(by("Vega"), t)).toEqual([]);
  });

  // T-195: a pair within a system, by a published orbit not in ORB6
  it("VN-EXT-032: Epsilon Indi Ba and Bb, a pair about Epsilon Indi A, by Chen et al. 2022's orbit", () => {
    const t = tOfB(2005.423);
    expect(companionsOf(by("Epsilon Indi"), t).map((c) => c.star.name)).toEqual(["Epsilon Indi Ba", "Epsilon Indi Bb"]);
    // from Bb: its primary, and the system's top star
    expect(companionsOf(by("Epsilon Indi Bb"), t).map((c) => c.star.name)).toEqual(["Epsilon Indi", "Epsilon Indi Ba"]);
    const [bb] = companionsOf(by("Epsilon Indi Ba"), t).filter((c) => c.star.name === "Epsilon Indi Bb");
    // Chen et al. 2022 Table 3 at 2005.423: 0.93141 arcsec, 142.648 deg
    expect(Math.abs(bb!.rhoArcsec - 0.93141)).toBeLessThan(0.005);
    expect(Math.abs(bb!.thetaDeg - 142.648)).toBeLessThan(0.3);
    expect(bb!.orbit?.bibcode).toBe("2022AJ....163..288C");
    // Ba about A is not an orbit: about 402 arcsec (1,460 au across the sky) at their catalogue places
    const [ba] = companionsOf(by("Epsilon Indi"), t);
    expect(ba!.orbit).toBeUndefined();
    expect(ba!.rhoArcsec).toBeGreaterThan(395);
    expect(ba!.rhoArcsec).toBeLessThan(410);
  });

  it("VN-EXT-032: Capella's giants and Epsilon Indi's brown dwarfs carry their papers' radii and temperatures", () => {
    const aa = by("Capella Aa");
    const ab = by("Capella Ab");
    // Torres et al. 2015 Table 3
    expect(neighbourRadiusKm(aa)! / 695_700).toBeCloseTo(11.98, 9);
    expect(neighbourRadiusKm(ab)! / 695_700).toBeCloseTo(8.83, 9);
    expect([aa.teff, ab.teff]).toEqual([
      { k: 4970, errK: 50, bibcode: "2015ApJ...807...26T" },
      { k: 5730, errK: 60, bibcode: "2015ApJ...807...26T" },
    ]);
    // the luminosities from R and T, as the paper's own (78.7 and 75.4 L_sun from Teff and R)
    expect(neighbourLuminosity(aa)!).toBeCloseTo(78.7, 0);
    expect(neighbourLuminosity(ab)!).toBeCloseTo(75.4, 0);
    // Chen et al. 2022: the radius from its log L and SM08 temperature, so the luminosity gives back log L
    for (const [n, logL, k] of [
      ["Epsilon Indi Ba", -4.691, 1312],
      ["Epsilon Indi Bb", -5.224, 972],
    ] as const) {
      const s = by(n);
      expect(s.teff?.k, n).toBe(k);
      expect(s.radius?.logL, n).toBe(logL);
      expect(Math.log10(neighbourLuminosity(s)!), n).toBeCloseTo(logL, 3);
      // a Jupiter radius or so (0.10 R_sun)
      expect(s.radius!.rsun, n).toBeGreaterThan(0.08);
      expect(s.radius!.rsun, n).toBeLessThan(0.1);
    }
  });

  it("VN-EXT-032: a companion without an orbit stays at its catalogue position, at its primary's distance", () => {
    const eph = withNeighbours(sunAtOrigin);
    const c = by("Castor C");
    const out = new Float64Array(6);
    eph.state(c.id, tOfB(2025), out);
    const at = neighbourPosition(c, new Float64Array(3));
    for (let k = 0; k < 3; k++) expect(out[k]).toBe(at[k]);
    expect(neighbourPc(c)).toBe(neighbourPc(by("Castor")));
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
