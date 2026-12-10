import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gapDepth, histogram, RESONANCES, semiMajorAxes } from "./kirkwood";
import { packSmallBodies } from "./pack";

// T-231 (VN-INF-020): the Kirkwood gaps in the shipped small-body set (public/smallbodies/mpc.bin, from the MPC's
// MPCORB). Resonance places: Kirkwood (1867); a_J from JPL's approximate Keplerian elements.

const file = readFileSync(new URL("../../../public/smallbodies/mpc.bin", import.meta.url));
const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);

describe("Kirkwood gaps (VN-INF-020)", () => {
  it("VN-INF-020: Jupiter's resonances at 2.06, 2.50, 2.82, 2.96 and 3.28 AU", () => {
    expect(RESONANCES.map((r) => `${r.p}:${r.q}`)).toEqual(["4:1", "3:1", "5:2", "7:3", "2:1"]);
    expect(RESONANCES.map((r) => r.a.toFixed(2))).toEqual(["2.06", "2.50", "2.82", "2.96", "3.28"]);
  });

  it("VN-INF-020: semi-major axes read from the file, and binned at 0.01 AU from 2.0 to 3.6 AU", () => {
    const list = [2.005, 2.5, 3.599, 3.7].map((a) => ({ a, e: 0.1, i: 0.1, node: 0, peri: 0, m: 0, pop: 0 }));
    const a = semiMajorAxes(packSmallBodies(list, 0).slice().buffer);
    expect(Array.from(a, (x) => Number(x.toFixed(3)))).toEqual([2.005, 2.5, 3.599, 3.7]);
    const h = histogram(a);
    expect(h.length).toBe(160);
    expect([h[0], h[50], h[159]]).toEqual([1, 1, 1]);
    expect(h.reduce((s, x) => s + x, 0)).toBe(3);
    expect(() => semiMajorAxes(new ArrayBuffer(8))).toThrow(/not a small-body file/);
  });

  it("VN-INF-020: on the shipped set the gaps at 3:1, 5:2, 7:3 and 2:1 hold under a third of their surroundings", () => {
    const h = histogram(semiMajorAxes(buf));
    expect(h.reduce((s, x) => s + x, 0)).toBeGreaterThan(30_000);
    for (const r of RESONANCES.filter((x) => x.p !== 4)) expect(gapDepth(h, r.a), `${r.p}:${r.q}`).toBeLessThan(1 / 3);
    // and not everywhere: the middle of the belt between the gaps is full
    expect(gapDepth(h, 2.7)).toBeGreaterThan(0.5);
  });
});
