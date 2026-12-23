import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { GALAXY_CMB_KMS, groundSpeed, SUN_AU_A_YEAR, SUN_CMB, SUN_GALACTIC, SUN_GALACTIC_ECL } from "./galactic";
import { eclipticFromGalactic } from "./ism";
import { GALAXY, pathPoint, type StateOf } from "./pathframe";
import { lonLatDeg } from "./sky/galactic";
import { parseUtc } from "./time/scales";

// T-290 (VN-SCN-033). References: Schoenrich, Binney and Dehnen 2010 (U, V, W); Planck 2018 results I, Table 3 (the
// solar dipole, in galactic and, for the check, ecliptic coordinates as given by its WMAP forerunner: 171.6, -11.1);
// the Galaxy against the microwave background: 552 +- 6 km/s towards (266.5, 29.1) (Kogut et al. 1993, ApJ 419, 1,
// with 220 km/s for the turn).

const unit = (v: ArrayLike<number>) => Array.from(v, (x) => x / Math.hypot(v[0]!, v[1]!, v[2]!));

describe("the Sun through the Galaxy (T-290)", () => {
  it("VN-SCN-033: the solar velocity vector is (11.1, 242.24, 7.25) km/s, steeply across the ecliptic", () => {
    expect(SUN_GALACTIC).toEqual([11.1, 242.24, 7.25]);
    expect(Math.hypot(...SUN_GALACTIC_ECL)).toBeCloseTo(242.6, 1);
    // the turn is towards galactic (90, 0): RA 318.00, Dec +48.33 (J2000), 59.6 degrees north of the ecliptic
    expect(lonLatDeg(unit(eclipticFromGalactic([0, 1, 0], new Float64Array(3))))[1]).toBeCloseTo(59.6, 0);
    expect(SUN_AU_A_YEAR).toBeCloseTo(51.2, 1);
  });

  it("VN-SCN-033: the microwave background dipole is Planck's, and the Galaxy's own speed follows", () => {
    const [lon, lat] = lonLatDeg(unit(eclipticFromGalactic(SUN_CMB, new Float64Array(3))));
    expect(lon).toBeCloseTo(171.6, 0);
    expect(lat).toBeCloseTo(-11.1, 0);
    expect(Math.abs(GALAXY_CMB_KMS - 552)).toBeLessThan(10);
  });

  it("VN-SCN-033: the ground turns at 465 m/s on the equator, half that near 60 degrees, not at all at the pole", () => {
    expect(groundSpeed(0)).toBeCloseTo(0.4651, 4);
    expect(groundSpeed(60) / groundSpeed(0)).toBeCloseTo(0.501, 3);
    expect(groundSpeed(-90)).toBeCloseTo(0, 12);
  });

  it("VN-SCN-033: in the Galaxy's frame the Sun runs straight and Earth winds about it, 51 AU a turn", async () => {
    const dir = new URL("../../public/ephem/", import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
    const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
    const t0 = parseUtc("2026-01-01T00:00:00Z");
    const year = 365.25 * 86_400;
    for (let k = 0; k <= 13; k++) await eph.load(t0 + (k * year) / 12, [399]);
    const stateOf: StateOf = (id, t, out, o) => eph.state(id, t, out, o) === "ok";
    const frame = { centre: GALAXY, rotating: false };
    const [a, b, sun] = [new Float64Array(3), new Float64Array(3), new Float64Array(3)];
    expect(pathPoint(stateOf, 399, t0, frame, a)).toBe(true);
    expect(pathPoint(stateOf, 399, t0 + year, frame, b)).toBe(true);
    expect(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!) / AU_KM).toBeCloseTo(51.2, 1);
    for (let k = 0; k < 12; k++) {
      const t = t0 + (k * year) / 12;
      pathPoint(stateOf, 399, t, frame, a);
      expect(pathPoint(stateOf, 10, t, frame, sun)).toBe(true);
      const d = Math.hypot(a[0]! - sun[0]!, a[1]! - sun[1]!, a[2]! - sun[2]!) / AU_KM;
      expect(d).toBeGreaterThan(0.982);
      expect(d).toBeLessThan(1.018);
      for (let i = 0; i < 3; i++) expect(sun[i]).toBeCloseTo(SUN_GALACTIC_ECL[i]! * t, 0);
    }
  });
});
