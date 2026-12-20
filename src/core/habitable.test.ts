import { describe, expect, it } from "vitest";
import {
  FROST_K,
  frostLabel,
  frostLineAu,
  habitableZone,
  hostZone,
  SUN_FROST_AU,
  SUN_TEFF_K,
  SUN_ZONE,
  zoneLabel,
} from "./habitable";
import { NEIGHBOURS } from "./neighbours";

const star = (name: string) => NEIGHBOURS.find((n) => n.name === name)!;

describe("habitable zone and frost line", () => {
  it("VN-SCN-022: the Sun's conservative zone is 0.97 to 1.70 AU (Kopparapu et al. 2013, Table 2, Earth)", () => {
    // Table 2 (arXiv:1301.6674v2): Earth runaway greenhouse 0.97 AU, maximum greenhouse 1.70 AU; the requirement's
    // "about 1.67" is Kasting et al. 1993's outer edge (D-047).
    // Table 2 gives two decimals (Table 3's fit puts the runaway edge at 0.975): within its 0.01
    expect(Math.abs(SUN_ZONE.innerAu - 0.97)).toBeLessThan(0.01);
    expect(Math.abs(SUN_ZONE.outerAu - 1.7)).toBeLessThan(0.01);
    expect(Math.abs(SUN_ZONE.moistAu - 0.99)).toBeLessThan(0.01);
    expect(SUN_ZONE.outsideFit).toBe(false);
    // at the Sun's temperature S_eff is the table's S_eff_sun: d = 1/sqrt(1.0512), 1/sqrt(0.3438)
    expect(habitableZone(SUN_TEFF_K, 1).innerAu).toBeCloseTo(1 / Math.sqrt(1.0512), 12);
    expect(habitableZone(SUN_TEFF_K, 1).outerAu).toBeCloseTo(1 / Math.sqrt(0.3438), 12);
  });

  it("VN-SCN-022: the frost line is 2.7 AU (Hayashi 1981: 280 K at 1 AU, ice at 170 K)", () => {
    expect(FROST_K).toBe(170);
    expect(frostLineAu(1)).toBeCloseTo(2.7, 1);
    expect(frostLineAu(4)).toBeCloseTo(2 * frostLineAu(1), 12);
  });

  it("VN-SCN-022: a host's zone scales as the square root of its luminosity and moves out with cooler light", () => {
    const sunlike = habitableZone(SUN_TEFF_K, 4);
    expect(sunlike.innerAu).toBeCloseTo(2 * SUN_ZONE.innerAu, 12);
    // a cooler star at the same luminosity: redder light warms a planet more (less Rayleigh scattering), so S_eff
    // falls and both edges move out
    const cool = habitableZone(3500, 1);
    expect(cool.innerAu).toBeGreaterThan(SUN_ZONE.innerAu);
    expect(cool.outerAu).toBeGreaterThan(SUN_ZONE.outerAu);
    expect(habitableZone(2500, 1).outsideFit).toBe(true);
    expect(habitableZone(7300, 1).outsideFit).toBe(true);
    expect(habitableZone(7200, 1).outsideFit).toBe(false);
  });

  it("VN-SCN-022: neighbour hosts' zones from their luminosity and temperature", () => {
    const proxima = hostZone(star("Proxima Centauri"))!;
    // Proxima b orbits at 0.0485 AU (Anglada-Escudé et al. 2016), inside the zone
    expect(proxima.innerAu).toBeLessThan(0.0485);
    expect(proxima.outerAu).toBeGreaterThan(0.0485);
    expect(proxima.outsideFit).toBe(false);
    const trappist = hostZone(star("TRAPPIST-1"))!;
    expect(trappist.outsideFit).toBe(true); // 2475 K, below the fit's 2600 K
    // TRAPPIST-1e at 0.029 AU (Agol et al. 2021) lies in the zone
    expect(trappist.innerAu).toBeLessThan(0.029);
    expect(trappist.outerAu).toBeGreaterThan(0.029);
    const { teff: _, ...noTeff } = star("Proxima Centauri");
    expect(hostZone(noTeff)).toBeNull();
  });

  it("VN-SCN-022: the rings' labels", () => {
    expect(zoneLabel(SUN_ZONE)).toBe("Habitable zone 0.98–1.71 AU");
    expect(zoneLabel(habitableZone(2475, 0.0005))).toMatch(/ \(extrapolated\)$/);
    expect(frostLabel(SUN_FROST_AU)).toBe("Frost line 2.7 AU");
  });
});
