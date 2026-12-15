import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CONSTELLATION_COUNT,
  constellationLabels,
  constellationSegments,
  constellationAt,
  densifyRing,
  indexBounds,
  insideRing,
  validateConstellations,
} from "./constellations";

// T-254 (VN-SCN-017): the shipped constellation file (F3-like: generated and committed, public/stars). Reference
// places: J2000 positions of named stars from SIMBAD (rounded to 0.001 deg), and the IAU constellation each lies in
// (IAU, "The Constellations", https://www.iau.org/public/themes/constellations/).

const file = validateConstellations(
  JSON.parse(readFileSync(new URL("../../../public/stars/constellations.json", import.meta.url), "utf8")),
);
const index = indexBounds(file);

const STARS: [string, number, number, string][] = [
  ["Betelgeuse", 88.793, 7.407, "Ori"],
  ["Polaris", 37.955, 89.264, "UMi"],
  ["Sirius", 101.287, -16.716, "CMa"],
  ["Vega", 279.235, 38.784, "Lyr"],
  ["Acrux", 186.65, -63.099, "Cru"],
  ["Sigma Octantis", 317.195, -88.956, "Oct"],
  ["Antares", 247.352, -26.432, "Sco"],
  ["Deneb", 310.358, 45.28, "Cyg"],
  ["Alpheratz", 2.097, 29.09, "And"],
  ["Unukalhai (Serpens Caput)", 236.067, 6.426, "Ser"],
  ["Eta Serpentis (Serpens Cauda)", 275.327, -2.899, "Ser"],
  ["Fomalhaut", 344.413, -29.622, "PsA"],
  ["Canopus", 95.988, -52.696, "Car"],
];

describe("constellations", () => {
  it("VN-SCN-017: parses 88 constellations with names, figures and 89 boundary polygons (Serpens has two)", () => {
    expect(file.constellations).toHaveLength(CONSTELLATION_COUNT);
    expect(file.constellations.reduce((n, c) => n + c.bounds.length, 0)).toBe(89);
    expect(file.constellations.find((c) => c.id === "Ser")!.bounds).toHaveLength(2);
    expect(file.constellations.find((c) => c.id === "Ori")!.name).toBe("Orion");
    expect(file.constellations.every((c) => c.lines.length > 0)).toBe(true);
    expect(file.licence).toMatch(/BSD/);
  });

  it.each(STARS)("VN-SCN-017: %s lies in the right constellation", (_name, ra, dec, id) => {
    expect(constellationAt(index, ra, dec)).toBe(id);
  });

  it("VN-SCN-017: the boundaries tile the sky: each of 400 spread directions lies in exactly one constellation", () => {
    const n = 400;
    let bad = 0;
    for (let i = 0; i < n; i++) {
      const z = 1 - (2 * (i + 0.5)) / n;
      const ra = (((i * 137.50776405) % 360) + 360) % 360;
      const dec = (Math.asin(z) * 180) / Math.PI;
      const hits = index.filter((c) => c.rings.some((r) => insideRing(r, ra, dec))).length;
      if (hits !== 1) bad++;
    }
    expect(bad).toBe(0);
  });

  it("densifies a ring along parallels and closes it", () => {
    const d = densifyRing([350, 10, 10, 10, 10, 20, 350, 20], 1);
    expect(d.slice(-2)).toEqual([350, 10]);
    // 20 deg of RA at dec 10 (about 19.7 deg of arc) in 1 deg steps goes the short way through 0
    expect(d[2]).toBeCloseTo(351.0, 1);
    expect(insideRing(d, 0, 15)).toBe(true);
    expect(insideRing(d, 180, 15)).toBe(false);
  });

  it("rejects a file with a constellation missing", () => {
    expect(() => validateConstellations({ ...file, constellations: file.constellations.slice(1) })).toThrow(/87/);
  });
});

describe("constellation segments", () => {
  it("VN-SCN-017: figure and boundary segments are unit vectors; Orion's label is near Orion", () => {
    const lines = constellationSegments(file, "lines");
    const bounds = constellationSegments(file, "bounds", 2);
    expect(lines.length % 6).toBe(0);
    expect(bounds.length).toBeGreaterThan(lines.length);
    for (const s of [lines, bounds])
      for (let i = 0; i < s.length; i += 3) expect(Math.hypot(s[i]!, s[i + 1]!, s[i + 2]!)).toBeCloseTo(1, 9);
    const ori = constellationLabels(file).find((l) => l.id === "Ori")!;
    expect(ori.name).toBe("Orion");
    // Orion straddles the celestial equator near ecliptic longitude 85 deg, latitude about -15 to +15
    const lon = (Math.atan2(ori.dir[1]!, ori.dir[0]!) * 180) / Math.PI;
    expect(Math.abs(lon - 85)).toBeLessThan(10);
  });
});
