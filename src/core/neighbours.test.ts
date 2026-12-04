import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { equatorialFromEcliptic } from "./frames";
import { BLACK_HOLES, blackHoleLabel, LY_PC, NEIGHBOURS, neighbourLabel, neighbourPosition } from "./neighbours";
import { PC_KM } from "./sky/gaia";

// T-130 (VN-EXT-026): named stars of the neighbourhood, from SIMBAD.

/** The SIMBAD rows recorded when data/neighbours.json was made (testdata/simbad/neighbours.csv). */
function recorded(): Map<string, string[]> {
  const lines = readFileSync(new URL("../../testdata/simbad/neighbours.csv", import.meta.url), "utf8")
    .trim()
    .split("\n");
  const out = new Map<string, string[]>();
  for (const line of lines.slice(1)) {
    const cells = [...line.matchAll(/"([^"]*)"/g)].map((m) => m[1]!);
    out.set(cells[0]!, cells);
  }
  return out;
}

describe("named neighbour stars (VN-EXT-026)", () => {
  it("VN-EXT-026: every entry is a recorded SIMBAD row, unchanged, with one name each", () => {
    const rows = recorded();
    expect(NEIGHBOURS.length + BLACK_HOLES.length).toBe(rows.size);
    expect(new Set(NEIGHBOURS.map((s) => s.name)).size).toBe(NEIGHBOURS.length);
    for (const s of NEIGHBOURS) {
      const r = rows.get(s.simbad);
      expect(r, s.simbad).toBeDefined();
      expect(s.raDeg).toBe(Number(r![2]));
      expect(s.decDeg).toBe(Number(r![3]));
      expect(s.plxMas).toBe(Number(r![4]));
      expect(s.plxMas).toBeGreaterThan(20); // within the 50 pc of the Gaia neighbourhood (VN-EXT-020)
    }
  });

  it("VN-EXT-026: Proxima Centauri is 4.25 ly (1.30 pc) away, toward its catalogue direction", () => {
    const p = NEIGHBOURS.find((s) => s.name === "Proxima Centauri")!;
    const v = neighbourPosition(p, new Float64Array(3));
    const km = Math.hypot(v[0]!, v[1]!, v[2]!);
    // Gaia DR3 parallax 768.0665 mas: 1.30197 pc, 4.2465 ly
    expect(km / PC_KM).toBeCloseTo(1.30197, 5);
    expect((km / PC_KM) * LY_PC).toBeCloseTo(4.2465, 3);
    const eq = equatorialFromEcliptic(v);
    const ra = ((Math.atan2(eq[1]!, eq[0]!) * 180) / Math.PI + 360) % 360;
    const dec = (Math.asin(eq[2]! / km) * 180) / Math.PI;
    expect(ra).toBeCloseTo(217.42894, 4);
    expect(dec).toBeCloseTo(-62.67949, 4);
  });

  it("VN-EXT-026: labels give the distance in light-years and parsecs", () => {
    const by = (n: string) => NEIGHBOURS.find((s) => s.name === n)!;
    expect(neighbourLabel(by("Proxima Centauri"))).toBe("Proxima Centauri · 4.25 ly (1.30 pc)");
    expect(neighbourLabel(by("Sirius"))).toBe("Sirius · 8.60 ly (2.64 pc)");
    expect(neighbourLabel(by("Aldebaran"))).toBe("Aldebaran · 66.6 ly (20.4 pc)");
  });

  it("VN-EXT-026: nearest first", () => {
    const d = NEIGHBOURS.map((s) => 1 / s.plxMas);
    expect(NEIGHBOURS[0]!.name).toBe("Proxima Centauri");
    expect([...d].sort((a, b) => a - b)).toEqual(d);
  });

  it("VN-EXT-027: Gaia BH1 is the recorded Gaia DR3 source, 483 pc away", () => {
    const rows = recorded();
    expect(BLACK_HOLES.map((b) => b.name)).toEqual(["Gaia BH1"]);
    const bh = BLACK_HOLES[0]!;
    // Gaia DR3 4373465352415301632 is Gaia BH1 (El-Badry et al. 2023, MNRAS 518, 1057: 480 +/- 4 pc)
    const r = rows.get(bh.simbad)!;
    expect([bh.raDeg, bh.decDeg, bh.plxMas]).toEqual([Number(r[2]), Number(r[3]), Number(r[4])]);
    const v = neighbourPosition(bh, new Float64Array(3));
    const pc = Math.hypot(v[0]!, v[1]!, v[2]!) / PC_KM;
    expect(Math.abs(pc - 480)).toBeLessThan(10);
    expect(blackHoleLabel(bh)).toBe("Gaia BH1 · black hole · 1,580 ly (483 pc)");
  });
});
