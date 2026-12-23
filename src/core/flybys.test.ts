import { describe, expect, it } from "vitest";
import { equatorialFromEcliptic } from "./frames";
import { FLYBYS, flybyLabel, flybyPath } from "./flybys";

// T-285 (VN-SCN-029): Scholz's star and Gliese 710 past the Sun, against the papers' own straight-line results.

const PC_AU = 648_000 / Math.PI;
const [scholz, gl710] = [FLYBYS[0]!, FLYBYS[1]!];

describe("stellar flybys", () => {
  it("VN-SCN-029: Scholz's star passed 0.25 pc away 70.7 thousand years ago, where Mamajek et al. 2015 put it", () => {
    const f = flybyPath(scholz);
    expect(f.years / -70_700).toBeCloseTo(1, 1);
    expect(Math.abs(f.years + 70_700)).toBeLessThan(700);
    expect(Math.abs(f.au / PC_AU - 0.25)).toBeLessThan(0.005);
    // their linear trajectory's point, galactic (X, Y, Z) = (-0.125, 0.119, 0.185) pc; ICRS to galactic (Hipparcos)
    const e = equatorialFromEcliptic(f.at).map((x) => x / (f.au * 149_597_870.7));
    const M = [
      [-0.0548755604, -0.8734370902, -0.4838350155],
      [0.4941094279, -0.44482963, 0.7469822445],
      [-0.867666149, -0.1980763734, 0.4559837762],
    ];
    const g = M.map((row) => row[0]! * e[0]! + row[1]! * e[1]! + row[2]! * e[2]!);
    const p = [-0.125, 0.119, 0.185];
    const cos = (g[0]! * p[0]! + g[1]! * p[1]! + g[2]! * p[2]!) / Math.hypot(...p);
    expect((Math.acos(Math.min(1, cos)) * 180) / Math.PI).toBeLessThan(1);
  });

  it("VN-SCN-029: Gliese 710 passes in 1.28 million years; 0.0555 pc without the Galaxy's pull (Bailer-Jones 2018)", () => {
    const f = flybyPath(gl710);
    expect(Math.abs(f.years / 1_281_000 - 1)).toBeLessThan(0.01);
    expect(Math.abs(f.au / PC_AU / 0.0555 - 1)).toBeLessThan(0.05);
  });

  it("VN-SCN-029: both pass inside the Oort cloud's outer edge, labelled with the published approach", () => {
    for (const s of FLYBYS) expect(flybyPath(s).au).toBeLessThan(100_000);
    expect(flybyLabel(scholz)).toBe("Scholz's star · 52,000 AU from the Sun 70,000 years ago");
    expect(flybyLabel(gl710)).toBe("Gliese 710 · 13,900 AU from the Sun in 1.28 million years");
  });
});
