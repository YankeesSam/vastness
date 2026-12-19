import { describe, expect, it } from "vitest";
import { AU_KM } from "../constants.ts";
import {
  apparentMag,
  decodeGaia,
  encodeGaia,
  GAIA_EPOCH_YEARS,
  GAIA_MIN_ALPHA,
  GAIA_STRIDE,
  gaiaAlpha,
  gaiaPositionAt,
  NEIGHBOURHOOD_FULL_KM,
  NEIGHBOURHOOD_START_KM,
  neighbourhoodFade,
  PC_KM,
} from "./gaia.ts";
import { colourFromBv, colourFromTemperature, starAlpha, temperatureFromBv } from "./stars.ts";

describe("Gaia neighbourhood (VN-EXT-020)", () => {
  it("VN-EXT-020: encode and decode round-trip; a wrong magic, version or size is refused", () => {
    const data = Float32Array.from([1, 2, 3, 13.4, 3071, 1e-5, -2e-5, 0, 0, 0, 20, 5, NaN, 0, 0, 3e-6]);
    const set = decodeGaia(encodeGaia(data));
    expect(set.count).toBe(2);
    expect(Array.from(set.data.subarray(0, 12))).toEqual(Array.from(data.subarray(0, 12)));
    expect(set.data[12]).toBeNaN();
    expect(set.data[15]).toBe(data[15]);
    const bad = encodeGaia(data);
    new DataView(bad).setUint32(0, 0, true);
    expect(() => decodeGaia(bad)).toThrow(/not a Gaia file/);
    const v1 = encodeGaia(data);
    new DataView(v1).setUint32(4, 1, true);
    expect(() => decodeGaia(v1)).toThrow(/version/);
    expect(() => decodeGaia(encodeGaia(data).slice(0, 20))).toThrow(/size/);
    expect(() => encodeGaia(new Float32Array(GAIA_STRIDE + 1))).toThrow();
  });

  it("VN-SCN-023: a star moves on a straight line at its velocity from the Gaia epoch (J2016.0)", () => {
    const set = decodeGaia(encodeGaia(Float32Array.from([1, 2, 3, 10, 5000, 0.5, -0.25, 0.125])));
    const p = new Float64Array(3);
    gaiaPositionAt(set, 0, GAIA_EPOCH_YEARS, p);
    expect(Array.from(p)).toEqual([1, 2, 3]);
    gaiaPositionAt(set, 0, GAIA_EPOCH_YEARS + 8, p);
    expect(Array.from(p)).toEqual([5, 0, 4]);
    gaiaPositionAt(set, 0, 0, p); // J2000, 16 years before the Gaia epoch
    expect(Array.from(p)).toEqual([-7, 6, 1]);
  });

  it("VN-EXT-020: a parsec is 648000/pi AU (IAU 2015 B2)", () => {
    expect(PC_KM).toBeCloseTo((648000 / Math.PI) * AU_KM, 0);
    expect(PC_KM / 3.0856775814913673e13).toBeCloseTo(1, 12);
  });

  it("VN-EXT-020: apparent magnitude from absolute magnitude and distance", () => {
    expect(apparentMag(4.83, 10)).toBeCloseTo(4.83, 12);
    expect(apparentMag(4.83, 100)).toBeCloseTo(9.83, 12);
    expect(apparentMag(13.41, 1.302)).toBeCloseTo(13.41 + 5 * Math.log10(1.302) - 5, 12);
  });

  it("VN-EXT-020: the neighbourhood shows once the camera leaves the solar system (past the heliopause)", () => {
    expect(NEIGHBOURHOOD_START_KM).toBeGreaterThan(120 * AU_KM); // Voyager 1 crossed the heliopause at 121.6 AU
    expect(neighbourhoodFade(1e9)).toBe(0);
    expect(neighbourhoodFade(NEIGHBOURHOOD_START_KM)).toBe(0);
    expect(neighbourhoodFade(NEIGHBOURHOOD_FULL_KM)).toBe(1);
    expect(neighbourhoodFade(1e15)).toBe(1);
    const mid = neighbourhoodFade(Math.sqrt(NEIGHBOURHOOD_START_KM * NEIGHBOURHOOD_FULL_KM));
    expect(mid).toBeCloseTo(0.5, 12);
    expect(neighbourhoodFade(Number.NaN)).toBe(0);
  });

  it("VN-EXT-020: faint stars keep a floor opacity; bright ones follow the sky's ramp; dim scales both", () => {
    expect(gaiaAlpha(15)).toBe(GAIA_MIN_ALPHA);
    expect(gaiaAlpha(0)).toBe(starAlpha(0));
    expect(gaiaAlpha(15, 0.5)).toBeCloseTo(GAIA_MIN_ALPHA / 2, 12);
    expect(gaiaAlpha(15, 0)).toBe(0);
  });

  it("VN-EXT-020: colour from temperature matches the B-V path and is white when unknown", () => {
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    colourFromBv(0.65, a);
    colourFromTemperature(temperatureFromBv(0.65), b);
    expect(Array.from(b)).toEqual(Array.from(a));
    colourFromTemperature(NaN, b);
    expect(Array.from(b)).toEqual([1, 1, 1]);
    colourFromTemperature(3000, b);
    expect(b[0]).toBe(1);
    expect(b[2]!).toBeLessThan(0.5); // a red dwarf is red
  });
});
