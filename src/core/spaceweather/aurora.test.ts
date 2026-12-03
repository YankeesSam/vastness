import { describe, expect, it } from "vitest";
import type { OvationFile } from "./types";
import { AURORA_COLS, AURORA_MIN, AURORA_ROWS, auroraAt, auroraTexels, type Aurora } from "./aurora";
import { tdbFromIso } from "./cme";

const file: OvationFile = {
  source: "s",
  credit: "c",
  retrieved: "2026-12-03",
  observed: "2026-12-03T13:00Z",
  forecast: "2026-12-03T14:14Z",
  rule: "r",
  droppedMax: 2,
  lats: [-70, 65],
  rows: [
    Array.from({ length: 360 }, () => 12),
    Array.from({ length: 360 }, (_, i) => (i === 100 ? 87 : i === 260 ? 3 : 30)),
  ],
};

/** RGBA alpha of the texel at geographic lat, east lon (the texture runs lon -180 at u = 0 to +180, lat -90 at v = 0). */
const alpha = (px: Uint8Array, lat: number, lon: number): number => {
  const col = (((lon + 180) % 360) + 360) % 360;
  return px[4 * ((lat + 90) * AURORA_COLS + col) + 3]!;
};

describe("aurora map (T-120)", () => {
  it("VN-EXT-018: shown only while the time is within the served span", () => {
    const a: Aurora = { ...file, t0: tdbFromIso(file.observed), t1: tdbFromIso(file.forecast) };
    expect(auroraAt(a, tdbFromIso("2026-12-03T13:30Z"))).toBe(true);
    expect(auroraAt(a, tdbFromIso("2026-12-03T12:59Z"))).toBe(false);
    expect(auroraAt(a, tdbFromIso("2026-12-03T14:15Z"))).toBe(false);
    expect(auroraAt(null, tdbFromIso("2026-12-03T13:30Z"))).toBe(false);
  });

  it("VN-EXT-018: texels on Earth's equirectangular layout, stronger where the chance is higher", () => {
    const px = auroraTexels(file);
    expect(px.length).toBe(4 * AURORA_COLS * AURORA_ROWS);
    expect(AURORA_ROWS).toBe(181);
    // east longitude 100 sits at column 280, longitude 260 (= -100) at column 80
    expect(alpha(px, 65, 100)).toBeGreaterThan(alpha(px, 65, 101));
    expect(alpha(px, 65, 101)).toBeGreaterThan(0);
    expect(alpha(px, -70, 0)).toBeGreaterThan(0);
    // below the shown minimum, and rows not kept, are clear
    expect(3).toBeLessThan(AURORA_MIN);
    expect(alpha(px, 65, 260)).toBe(0);
    expect(alpha(px, 0, 0)).toBe(0);
    expect(alpha(px, 64, 100)).toBe(0);
  });
});
