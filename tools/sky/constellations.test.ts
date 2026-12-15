import { describe, expect, it } from "vitest";
import { parseD3, serialise, worstVertex } from "./constellations.ts";

// T-254 (VN-SCN-017): d3-celestial's GeoJSON to the shipped form. Inputs written here in d3-celestial's shape
// (longitude -180..180 for right ascension); the real files are checked by src/core/sky/constellations.test.ts.

const feature = (id: string, type: string, coordinates: unknown, name?: string) => ({
  id,
  properties: name ? { name } : {},
  geometry: { type, coordinates },
});

function fake(n: number) {
  const ids = Array.from(
    { length: n },
    (_, i) => `C${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}`,
  );
  return {
    names: { features: ids.map((id) => feature(id, "Point", [-15, 10], `Name ${id}`)) },
    lines: {
      features: ids.map((id) =>
        feature(id, "MultiLineString", [
          [
            [-10, 5],
            [-5, 6],
          ],
        ]),
      ),
    },
    bounds: {
      features: ids.map((id) =>
        feature(id, "Polygon", [
          [
            [-20, 0],
            [0, 0],
            [0, 20],
            [-20, 20],
            [-20, 0],
          ],
        ]),
      ),
    },
  };
}

describe("tools/sky/constellations", () => {
  it("VN-SCN-017: turns longitudes into right ascensions, opens rings and keeps every constellation", () => {
    const f = fake(88);
    const out = parseD3(f.names, f.lines, f.bounds, "2026-12-14");
    expect(out.constellations).toHaveLength(88);
    const c = out.constellations[0]!;
    expect(c.label).toEqual([345, 10]);
    expect(c.lines).toEqual([[350, 5, 355, 6]]);
    expect(c.bounds).toEqual([[340, 0, 0, 0, 0, 20, 340, 20]]);
    const text = serialise(out);
    expect(JSON.parse(text)).toEqual(out);
    expect(text.endsWith("}\n")).toBe(true);
  });

  it("rejects 87 constellations and a figure for an unknown one", () => {
    const f = fake(87);
    expect(() => parseD3(f.names, f.lines, f.bounds, "2026-12-14")).toThrow(/87 constellations/);
    const g = fake(88);
    g.lines.features.push(
      feature("Zzz", "MultiLineString", [
        [
          [0, 0],
          [1, 1],
        ],
      ]),
    );
    expect(() => parseD3(g.names, g.lines, g.bounds, "2026-12-14")).toThrow(/Zzz/);
  });

  it("finds the line vertex farthest from a catalogue star", () => {
    const f = fake(88);
    const out = parseD3(f.names, f.lines, f.bounds, "2026-12-14");
    const w = worstVertex(out, [{ ra: 350, dec: 5 }]);
    expect(w.ra).toBe(355);
    expect(w.deg).toBeCloseTo(5.08, 1);
  });
});
