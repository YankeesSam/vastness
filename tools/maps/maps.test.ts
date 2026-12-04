import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { verify, type TextureManifest } from "../textures/fetch.ts";
import { checkAnchors, fillPlain, HEIGHT, imaged, meanNear, peakNear, SOURCES, tint, WIDTH } from "./maps.ts";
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

  it("VN-DOC-002, VN-EXT-023: Pluto, Charon and Ceres ship as built, credited, within the size", () => {
    const m = JSON.parse(readFileSync(new URL("data/textures.json", root), "utf8")) as TextureManifest;
    const sources = readFileSync(new URL("docs/DATA_SOURCES.md", root), "utf8");
    for (const s of SOURCES) {
      const e = m.bodies[String(s.id)]!;
      expect(e.built).toMatch(/^tools\/maps/);
      expect([e.width, e.height]).toEqual([WIDTH, HEIGHT]);
      expect(e.bytes).toBeLessThan(1_000_000);
      expect(sources).toContain(e.credit!);
      const file = new URL(`public/textures/${e.file}`, root);
      if (existsSync(file)) expect(verify(e, readFileSync(file))).toEqual([]);
    }
  });
});
