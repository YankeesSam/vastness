import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BODIES } from "../constants";
import { bodyToEcliptic } from "../rotation";
import { createVisibleNames, MIN_FEATURE_PX, surfaceNames, visibleNames, type NamesFile } from "./surface";

const load = (id: number): NamesFile =>
  JSON.parse(readFileSync(new URL(`../../../public/names/${id}.json`, import.meta.url), "utf8")) as NamesFile;
/** The body-fixed frame on the ecliptic axes. */
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const shown = (s: ReturnType<typeof surfaceNames>, v: ReturnType<typeof createVisibleNames>) =>
  Array.from({ length: v.count }, (_, k) => s.names[v.index[k]!]!);

describe("surface names (T-103)", () => {
  it("VN-EXT-008: only features facing the camera and big enough on screen, largest first", () => {
    const s = surfaceNames({
      features: [
        ["Near big", 0, 0, 100, 0],
        ["Far side", 0, 180, 500, 0],
        ["Small", 0, 10, 1, 0],
        ["Landing", 0, 5, 0.01, 1],
        ["North", 80, 0, 100, 0],
      ],
    });
    const v = createVisibleNames(10);
    // the camera 1000 km above longitude 0 of a 1000 km body: the centre lies at -x
    visibleNames(s, IDENTITY, [-2000, 0, 0], 1000, 1000, 1000, v);
    expect(shown(s, v)).toEqual(["Near big", "Landing"]);
    // positions: longitude 0 on the near side, 1000 km away; 5 degrees east is ecliptic +y, scene -z
    expect(v.pos[0]).toBeCloseTo(-1000, 6);
    expect(v.pos[5]).toBeCloseTo(-1000 * Math.sin((5 * Math.PI) / 180), 6);
    // from far away nothing spans enough pixels
    visibleNames(s, IDENTITY, [-1e6, 0, 0], 1000, 1000, 1000, v);
    expect(v.count).toBe(0);
    // capacity holds
    const one = createVisibleNames(1);
    visibleNames(s, IDENTITY, [-2000, 0, 0], 1000, 1000, 1000, one);
    expect(shown(s, one)).toEqual(["Near big"]);
  });

  it("VN-EXT-008: on the real Moon seen from above Tycho, Tycho is named at its place and the far side is not", () => {
    const f = load(301);
    const s = surfaceNames(f);
    const t = 820_497_669.184;
    const m = new Float64Array(9);
    expect(bodyToEcliptic(301, t, m)).toBe(true);
    const i = s.names.indexOf("Tycho");
    const u = s.unit.subarray(3 * i, 3 * i + 3);
    const e = [0, 3, 6].map((r) => m[r]! * u[0]! + m[r + 1]! * u[1]! + m[r + 2]! * u[2]!);
    const R = BODIES[301].radiusKm;
    const k = R + 1500;
    const centre = [-k * e[0]!, -k * e[2]!, k * e[1]!];
    const v = createVisibleNames(400);
    visibleNames(s, m, centre, R, R, 860, v);
    const names = shown(s, v);
    expect(names).toContain("Tycho");
    expect(names).not.toContain("Mendeleev"); // far side
    const at = names.indexOf("Tycho");
    const p = [...v.pos.subarray(3 * at, 3 * at + 3)];
    expect(Math.hypot(...p)).toBeCloseTo(1500, 3);
    expect(85 * (860 / 1500)).toBeGreaterThan(MIN_FEATURE_PX);
  });

  it("VN-EXT-008: the shipped files hold known features at their published coordinates", () => {
    const at = (id: number, name: string) => load(id).features.find((x) => x[0] === name)!;
    // planetarynames.wr.usgs.gov: east longitudes
    expect(at(301, "Tycho")).toEqual(["Tycho", -43.296, -11.215, 85.29, 0]);
    const olympus = at(499, "Olympus Mons");
    expect(olympus[1]).toBeCloseTo(18.6528, 3);
    expect(olympus[2]).toBeCloseTo(226.1975 - 360, 2);
    expect(at(499, "Gale").slice(1, 3)).toEqual([-5.367, 137.811]);
    expect(at(199, "Hun Kal").slice(1, 3)).toEqual([-0.455, -20.009]); // Mercury's 20 W meridian
    expect(at(299, "Maxwell Montes").slice(1, 3)).toEqual([65.2, 3.3]);
    expect(at(301, "Statio Tranquillitatis")[4]).toBe(1);
    expect(load(301).features.some((x) => / [A-Z]{1,2}$/.test(x[0]) && x[0].startsWith("Tycho"))).toBe(false);
    let total = 0;
    for (const id of [199, 299, 301, 499]) {
      const text = readFileSync(new URL(`../../../public/names/${id}.json`, import.meta.url), "utf8");
      total += text.length;
      expect(load(id).id).toBe(id);
    }
    expect(total).toBeLessThan(400_000);
  });
});
