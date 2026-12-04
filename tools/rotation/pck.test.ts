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
