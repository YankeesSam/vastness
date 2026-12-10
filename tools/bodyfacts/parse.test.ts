import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parsePlanetSheet, parseSatPeriods, parseSatPhys, parseSbdb, parseSunSheet, num, sbdbUrl } from "./parse";
import type { Fact } from "../../src/core/bodyfacts";

// T-209 (VN-INF-007): recorded copies of the sources (testdata/bodyfacts, retrieved 2026-12-09): the NSSDCA
// Planetary and Sun fact sheets whole, JPL's satellite tables trimmed to a few moons, three SBDB answers.

const read = (f: string) => readFileSync(new URL(`../../testdata/bodyfacts/${f}`, import.meta.url), "utf8");
const val = (f: Fact[] | undefined, k: string) => f?.find((x) => x.k === k);

describe("bodyfacts parsers", () => {
  it("num reads the sheets' numbers and refuses what is not one", () => {
    expect(num("12,104")).toBe(12104);
    expect(num("27.3*")).toBe(27.3);
    expect(num("1,988,400.")).toBe(1988400);
    expect(num("-5832.5")).toBe(-5832.5);
    expect(num("662.2e-9")).toBeCloseTo(6.622e-7, 12);
    expect(num("Unknown*")).toBeNull();
    expect(num("<0.0002")).toBeNull();
    expect(num("n/a")).toBeNull();
  });

  it("the planetary fact sheet: every planet, the Moon and Pluto", () => {
    const p = parsePlanetSheet(read("planetfact.html"));
    expect([...p.keys()].sort()).toEqual([199, 299, 301, 399, 499, 599, 699, 799, 899, 999]);
    const mercury = p.get(199);
    expect(val(mercury, "radius")!.v).toBe(2439.5);
    expect(val(mercury, "mass")!.v).toBeCloseTo(0.33e24, -20);
    expect(val(mercury, "day")!.v).toBe(4222.6);
    expect(val(mercury, "src" as never)).toBeUndefined();
    expect(mercury!.every((f) => f.src === "nssdca" && !f.derived)).toBe(true);
    expect(val(p.get(299), "rotation")!.v).toBe(-5832.5);
    expect(val(p.get(599), "moons")!.v).toBe(95);
    expect(val(p.get(699), "period")!.v).toBe(10747);
    // gas giants have no surface pressure on the sheet
    expect(val(p.get(599), "pressure")).toBeUndefined();
    expect(val(p.get(399), "tilt")!.v).toBe(23.4);
  });

  it("the Sun fact sheet", () => {
    const s = parseSunSheet(read("sunfact.html"));
    expect(val(s, "radius")!.v).toBe(695700);
    expect(val(s, "mass")!.v).toBeCloseTo(1.9884e30, -26);
    expect(val(s, "rotation")!.v).toBe(609.12);
    expect(val(s, "tilt")!.v).toBe(7.25);
  });

  it("JPL satellite physical parameters: mass, gravity and escape derived from GM", () => {
    const m = parseSatPhys(read("sats_phys_par.html"));
    const io = m.get(501)!;
    expect(val(io, "radius")!.v).toBe(1821.49);
    expect(val(io, "density")!.v).toBeCloseTo(3527.6, 6);
    expect(val(io, "mass")!.v / 8.93e22).toBeCloseTo(1, 2);
    expect(val(io, "mass")!.derived).toBe(true);
    expect(val(io, "gravity")!.v).toBeCloseTo(1.796, 2);
    expect(val(io, "escape")!.v).toBeCloseTo(2.558, 2);
    // Kerberos: GM is only an upper limit, so no mass, gravity or escape speed
    const k = m.get(904)!;
    expect(val(k, "radius")!.v).toBe(6);
    expect(val(k, "mass")).toBeUndefined();
    expect(val(k, "gravity")).toBeUndefined();
  });

  it("JPL satellite mean elements: the orbital period", () => {
    const p = parseSatPeriods(read("sats_elem.html"));
    expect(p.get(501)).toBe(1.762732); // as JPL lists it (Laplace-plane mean elements)
    expect(p.get(606)).toBe(15.945448);
    expect(p.get(301)).toBe(27.322);
  });

  it("SBDB: Bennu with GM, Halley with a diameter only, NEOWISE with no physical values", () => {
    const b = parseSbdb(read("sbdb_101955.json"));
    expect(val(b, "radius")!.v).toBeCloseTo(0.24222, 5);
    expect(val(b, "density")!.v).toBeCloseTo(1194, 6);
    expect(val(b, "rotation")!.v).toBe(4.296061);
    expect(val(b, "escape")!.v * 1000).toBeCloseTo(0.2, 1); // about 20 cm/s
    expect(val(b, "albedo")!.v).toBe(0.044);
    const h = parseSbdb(read("sbdb_1P.json"));
    expect(val(h, "radius")!.v).toBe(5.5);
    expect(val(h, "mass")).toBeUndefined();
    expect(val(h, "period")!.v).toBe(27700);
    const n = parseSbdb(read("sbdb_C_2020_F3.json"));
    expect(n.map((f) => f.k)).toEqual(["period"]);
    expect(sbdbUrl("C/2020 F3")).toBe("https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=C%2F2020%20F3&phys-par=1");
  });
});
