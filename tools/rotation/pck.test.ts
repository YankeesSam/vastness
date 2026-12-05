import { describe, expect, it } from "vitest";
import { moonModel, parseKernel } from "./pck";

// D-021 (T-137): pck00011 writes BODY4_MAX_PHASE_DEGREE = 2 without parentheses, so Mars's angles are triples
// (phase, rate, rate per T squared). Read as pairs, every Phobos and Deimos term after the first took the wrong angle.
const KERNEL = String.raw`
\begindata
        BODY4_MAX_PHASE_DEGREE = 2
        BODY4_NUT_PREC_ANGLES  = (
            190.72646643      15917.10818695   0
            21.46892470       31834.27934054   0
            189.63271560   41215158.18420050   12.711923222 )
        BODY401_POLE_RA  = ( 317.67071657    -0.10844326  0. )
        BODY401_POLE_DEC = (  52.88627266    -0.06134706  0. )
        BODY401_PM       = (  35.18774440  1128.84475928  9.536137031212154e-09 )
        BODY401_NUT_PREC_RA  = ( -1.78428399  0.02212824 )
        BODY401_NUT_PREC_DEC = ( -1.07516537  0.00668626 )
        BODY401_NUT_PREC_PM  = (  1.42421769  0  -1.143 )
\begintext
        BODY4_MAX_PHASE_DEGREE = 9
`;

describe("pck parser", () => {
  it("VN-SCN-009, D-021: reads scalar assignments written without parentheses, in data sections only", () => {
    expect(parseKernel(KERNEL).get("BODY4_MAX_PHASE_DEGREE")).toEqual([2]);
  });

  it("VN-SCN-009, D-021: Mars's angles are triples, so Phobos's terms take the right angle", () => {
    const m = moonModel(parseKernel(KERNEL), 401);
    expect(m.ra.terms).toEqual([
      [-1.78428399, 190.72646643, 15917.10818695, "T"],
      [0.02212824, 21.4689247, 31834.27934054, "T"],
    ]);
    expect(m.w.terms).toEqual([
      [1.42421769, 190.72646643, 15917.10818695, "T"],
      [-1.143, 189.6327156, 41215158.1842005, "T", 12.711923222],
    ]);
  });
});

describe("pck constants epoch", () => {
  it("VN-SCN-009, T-163: constants given at their own epoch (9P/Tempel 1) are moved to J2000", () => {
    const k = String.raw`
\begindata
           BODY1000093_POLE_RA       = (   255.       0.         0.  )
           BODY1000093_POLE_DEC      = (    64.5      0.         0.  )
           BODY1000093_PM            = (    69.2    212.807      0.  )
           BODY1000093_CONSTANTS_JED_EPOCH = 2455607.694660
\begintext
`;
    const m = moonModel(parseKernel(k), 1000093);
    const [w0, rate] = m.w.c as [number, number];
    expect(rate).toBe(212.807);
    // the meridian at the kernel's epoch is still 69.2 degrees
    const atEpoch = (((w0 + rate * (2455607.69466 - 2451545)) % 360) + 360) % 360;
    expect(atEpoch).toBeCloseTo(69.2, 6);
    expect(m.ra.c).toEqual([255, 0]);
  });
});

describe("pck body angles", () => {
  it("VN-SCN-009, T-168: a body's own NUT_PREC_ANGLES (Vesta's Dawn gravity kernel) are used before its system's", () => {
    const vars = parseKernel(String.raw`
\begindata
        BODY2000004_POLE_RA  = ( 309.06 -0.225 0.000298 )
        BODY2000004_POLE_DEC = ( 42.23 -0.052 0.000112 )
        BODY2000004_PM       = ( 284.64 1617.33 5.2e-12 )
        BODY2000004_NUT_PREC_ANGLES = ( 26.5 19838.8  168.0 9919.2 )
        BODY2000004_NUT_PREC_RA  = ( 0.000658 0.000377 )
        BODY2000004_NUT_PREC_DEC = ( 0. 0. )
        BODY2000004_NUT_PREC_PM  = ( 0. 0.000252 )
\begintext`);
    const m = moonModel(vars, 2000004);
    expect(m.ra).toEqual({
      c: [309.06, -0.225, 0.000298],
      terms: [
        [0.000658, 26.5, 19838.8, "T"],
        [0.000377, 168.0, 9919.2, "T"],
      ],
    });
    expect(m.dec).toEqual({ c: [42.23, -0.052, 0.000112] });
    expect(m.w).toEqual({ c: [284.64, 1617.33, 5.2e-12], terms: [[0.000252, 168.0, 9919.2, "T"]] });
  });
});
