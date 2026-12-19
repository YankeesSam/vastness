import { describe, expect, it } from "vitest";
import {
  ATMOSPHERES,
  LIMB_EXAGGERATION,
  limbGlow,
  limbLight,
  nightLightsWeight,
  scaleHeightKm,
  SHELL_SCALE_HEIGHTS,
} from "./atmosphere";

describe("atmosphere (T-257)", () => {
  it("VN-SCN-018: Earth, Venus, Mars and Titan have a limb, with their fact-sheet scale heights", () => {
    expect(ATMOSPHERES.map((a) => a.id).sort()).toEqual([299, 399, 499, 606]);
    const h = Object.fromEntries(ATMOSPHERES.map((a) => [a.name, a.scaleHeightKm]));
    expect(h).toEqual({ Earth: 8.5, Venus: 15.9, Mars: 11.1, Titan: 20.6 });
  });

  it("VN-SCN-018: Titan's scale height follows from the Huygens surface temperature (RT/Mg)", () => {
    expect(scaleHeightKm(93.65, 0.028, 1.352)).toBeCloseTo(20.6, 1);
    // the same formula gives Earth's fact-sheet value for its mean surface temperature (288 K, M = 28.97 g/mol)
    expect(scaleHeightKm(288, 0.02897, 9.81)).toBeCloseTo(8.4, 1);
  });

  it("VN-SCN-018: the limb thins as exp(-h/H): one exaggerated scale height up, the depth falls by e", () => {
    const H = 8.5 * LIMB_EXAGGERATION;
    const tau = (h: number) => -Math.log(1 - limbGlow(h, H));
    expect(tau(H) / tau(0)).toBeCloseTo(Math.exp(-1), 10);
    expect(tau(2 * H) / tau(0)).toBeCloseTo(Math.exp(-2), 10);
    expect(limbGlow(-5, H)).toBe(limbGlow(0, H));
    // the shell's edge holds next to nothing
    expect(limbGlow(SHELL_SCALE_HEIGHTS * H, H)).toBeLessThan(0.01);
    // Titan's limb is thicker than Earth's, in km and as a share of the radius
    expect(limbGlow(60, 20.6 * LIMB_EXAGGERATION)).toBeGreaterThan(limbGlow(60, H));
  });

  it("VN-SCN-018: city lights fade in across the terminator, full by civil dusk", () => {
    expect(nightLightsWeight(1)).toBe(0); // noon
    expect(nightLightsWeight(0.1)).toBe(0); // Sun 6 degrees up
    expect(nightLightsWeight(0)).toBeGreaterThan(0);
    expect(nightLightsWeight(0)).toBeLessThan(1);
    expect(nightLightsWeight(Math.sin((-6 * Math.PI) / 180))).toBe(1); // civil dusk
    expect(nightLightsWeight(-1)).toBe(1);
  });

  it("VN-SCN-018: the limb is lit on the day side and through a twilight arc past the terminator", () => {
    expect(limbLight(1)).toBe(1);
    expect(limbLight(0)).toBeGreaterThan(0.3);
    expect(limbLight(-0.2)).toBeGreaterThan(0);
    expect(limbLight(-0.5)).toBe(0);
  });
});
