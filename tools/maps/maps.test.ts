import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verify, type TextureManifest } from "../textures/fetch.ts";
import { checkAnchors, fillPlain, HEIGHT, imaged, level, meanNear, peakNear, SOURCES, tint, WIDTH } from "./maps.ts";
import type { Grid } from "../topo/grid.ts";

const root = new URL("../../", import.meta.url);

/** A 36 x 18 grid (10-degree cells from -180), tone `base`, with one bright cell and a NaN (unimaged) southern half. */
function grid(base: number): Grid {
  const g: Grid = { width: 36, height: 18, data: new Float32Array(36 * 18).fill(base) };
  for (let j = 9; j < 18; j++) for (let i = 0; i < 36; i++) g.data[j * 36 + i] = Number.NaN;
  // the cell holding 25 N, 125 E
  g.data[6 * 36 + 30] = 250;
  return g;
}

describe("global maps (T-164)", () => {
  it("VN-EXT-023: the imaged mean and share leave unimaged cells out; they are filled with one plain tone", () => {
    const g = grid(100);
    const { mean, share } = imaged(g);
    expect(share).toBeCloseTo(0.5, 9);
    expect(mean).toBeCloseTo((100 * (36 * 9 - 1) + 250) / (36 * 9), 6);
    fillPlain(g, mean);
    expect(g.data.every((v) => !Number.isNaN(v))).toBe(true);
    expect(g.data[17 * 36]).toBeCloseTo(mean, 4);
  });

  it("VN-EXT-023: landmarks are found by latitude and east longitude; a mirrored map fails its check", () => {
    const g = grid(100);
    expect(peakNear(g, 25, 125, 0)).toBe(250);
    expect(peakNear(g, 25, -125, 0)).toBe(100);
    expect(meanNear(g, 25, 125, 0)).toBe(250);
    const src = { ...SOURCES[2]!, anchors: [["spot", 25, 125, "bright", 2] as const].map((a) => [...a]) } as never;
    expect(checkAnchors(src, g, 100)).toEqual([]);
    const mirrored = { ...SOURCES[2]!, anchors: [["spot", 25, -125, "bright", 2]] } as never;
    expect(checkAnchors(mirrored, g, 100)).toHaveLength(1);
  });

  it("VN-EXT-023: the tint keeps the grey's brightest channel and the colour's hue", () => {
    const g: Grid = { width: 1, height: 1, data: Float32Array.of(200) };
    expect([...tint(g, "#d8c4a8")]).toEqual([200, Math.round((200 * 0xc4) / 0xd8), Math.round((200 * 0xa8) / 0xd8)]);
  });

  it("VN-EXT-023: levelling puts the imaged mean at the catalogue colour's brightest channel (T-167)", () => {
    const g: Grid = { width: 2, height: 1, data: Float32Array.of(50, 150) };
    level(g, 100, "#7d7f80");
    expect([...g.data]).toEqual([64, 192]);
  });

  it("VN-EXT-023: Triton and the five Uranian moons are mapped, each with a landmark (T-167)", () => {
    const ids = SOURCES.filter((s) => s.level).map((s) => s.id);
    expect(ids).toEqual([801, 701, 702, 703, 704, 705]);
    for (const s of SOURCES) expect(s.anchors.length).toBeGreaterThan(0);
  });

  it("VN-EXT-023: Vesta's HAMO map is read in Claudia Double-Prime, the meridian of its rotation and shape (T-188)", () => {
    const vesta = SOURCES.find((s) => s.id === 20000004)!;
    expect(vesta).toMatchObject({ name: "vesta", west: -180, format: "mosaic" });
    expect(vesta.url).toBe("https://planetarymaps.usgs.gov/mosaic/Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif");
    // Olbers Regio: (11 N, 0 E) in Claudia Double-Prime, (11 N, 210 E) in Dawn-Claudia (Li 2012, PDS Dawn
    // VESTA_COORDINATES); a map in Dawn-Claudia, read as Claudia Double-Prime, has it 210 degrees east
    const [what, lat, lon, kind] = vesta.anchors[0]!;
    expect([what, lat, lon, kind]).toEqual([expect.stringMatching(/^Olbers Regio/), 11, 0, "dark"]);
    const g: Grid = { width: 36, height: 18, data: new Float32Array(36 * 18).fill(100) };
    const dark = (lonE: number): void => {
      for (let j = 7; j <= 8; j++)
        for (let i = -1; i <= 1; i++) g.data[j * 36 + (((((lonE + 180) / 10 + i) % 36) + 36) % 36)] = 40;
    };
    dark(210);
    const one = { ...vesta, anchors: [[what, lat, lon, kind, 0.8, 1]] } as never;
    expect(checkAnchors(one, g, 100)).toHaveLength(1);
    g.data.fill(100);
    dark(0);
    expect(checkAnchors(one, g, 100)).toEqual([]);
  });

  it("VN-DOC-002, VN-EXT-023: Pluto, Charon, Ceres, Triton and the Uranian moons ship as built, credited, within the size", () => {
    const m = JSON.parse(readFileSync(new URL("data/textures.json", root), "utf8")) as TextureManifest;
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    for (const s of SOURCES) {
      const e = m.bodies[String(s.id)]!;
      expect(e.built).toMatch(/^tools\/maps/);
      expect([e.width, e.height]).toEqual(s.size ?? [WIDTH, HEIGHT]);
      expect(e.bytes).toBeLessThan(1_000_000);
      expect(sources).toContain(e.credit!);
      const file = new URL(`public/textures/${e.file}`, root);
      if (existsSync(file)) expect(verify(e, readFileSync(file))).toEqual([]);
    }
  });
});
