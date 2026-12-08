import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { relativePosition } from "../../src/core/binaries";
import { parseEphemeris, parseOrbits } from "./orb6";

// T-180 (VN-EXT-032): the ORB6 orbits recorded in testdata/neighbours (no network here) give the catalogue's own
// ephemeris.

const read = (p: string): string => readFileSync(new URL(`../../testdata/neighbours/${p}`, import.meta.url), "utf8");

describe("Sixth Orbit Catalog (VN-EXT-032)", () => {
  const orbits = parseOrbits(read("orb6orbits.txt"));
  const ephem = parseEphemeris(read("orb6ephem.txt"));

  it("VN-EXT-032: parses the orbit lines into elements in years and arcseconds", () => {
    expect(orbits).toHaveLength(9);
    // Luhman 16: periastron as a Julian year (code j, not in orb6format.txt), taken as a year as the ephemeris does
    expect(orbits.find((o) => o.pair === "LUH  16")!.tPeriYr).toBe(2018.06);
    const sirius = orbits.find((o) => o.wds === "06451-1643")!;
    expect(sirius).toEqual({
      wds: "06451-1643",
      pair: "AGC   1AB",
      periodYr: 50.1284,
      aArcsec: 7.4957,
      iDeg: 136.336,
      nodeDeg: 45.4,
      tPeriYr: 1994.5715,
      e: 0.59142,
      omegaDeg: 149.161,
      grade: 2,
      ref: "BdH2017",
      raDeg: 15 * (6 + 45 / 60 + 8.92 / 3600),
      decDeg: -(16 + 42 / 60 + 58.0 / 3600),
    });
    // Capella: period in days, axis in mas, periastron as a truncated JD
    const capella = orbits.find((o) => o.pair === "ANJ   1Aa,Ab")!;
    expect(capella.periodYr).toBeCloseTo(104.02128 / 365.242198781, 12);
    expect(capella.aArcsec).toBeCloseTo(0.056442, 12);
    expect(capella.tPeriYr).toBeCloseTo(1990.7, 2);
    // alpha Cen AC: arcminutes and centuries
    const ac = orbits.find((o) => o.pair === "LDS 494AC")!;
    expect(ac.aArcsec).toBeCloseTo(188.62 * 60, 9);
    expect(ac.periodYr).toBeCloseTo(547_000, 6);
    expect(ac.tPeriYr).toBeCloseTo(285_000, 6);
  });

  it("VN-EXT-032: theta and rho agree with the catalogue's ephemeris, 2025-2029, to its printed digits", () => {
    expect(ephem).toHaveLength(10); // one astrometric orbit (no line in orbits) above the nine
    // The ephemeris gives theta for the equinox of date; the orbits (and the scene) are for 2000. Precession turns
    // position angles by 0.00557 deg sin(RA) sec(Dec) a year (general precession in RA, 20.04 arcsec a year).
    const precess = (o: (typeof orbits)[number], yr: number): number =>
      ((0.005_567 * Math.sin((o.raDeg * Math.PI) / 180)) / Math.cos((o.decDeg * Math.PI) / 180)) * (yr - 2000);
    let n = 0;
    for (const o of orbits) {
      const e = ephem.find((x) => x.wds === o.wds && x.pair === o.pair && x.ref === o.ref);
      expect(e, o.pair).toBeDefined();
      for (const r of e!.rows) {
        const p = relativePosition(o, r.epochYr);
        const dTheta = ((p.thetaDeg + precess(o, r.epochYr) - r.thetaDeg + 540) % 360) - 180;
        // alpha Cen AC's rho is printed in arcminutes, as its axis is given
        const rho = o.pair === "LDS 494AC" ? p.rhoArcsec / 60 : p.rhoArcsec;
        // printed to 0.1 deg (half a step, and 0.01 deg for the first-order precession) and 1 mas (0.1 mas under 10)
        const rhoStep = r.rhoArcsec < 0.01 ? 0.0001 : 0.001;
        expect(Math.abs(dTheta), `${o.pair} ${r.epochYr} theta`).toBeLessThanOrEqual(0.06);
        expect(Math.abs(rho - r.rhoArcsec), `${o.pair} ${r.epochYr} rho`).toBeLessThanOrEqual(rhoStep / 2 + 1e-9);
        n++;
      }
    }
    expect(n).toBe(45);
  });
});
