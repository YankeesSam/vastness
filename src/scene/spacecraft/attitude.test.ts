import { describe, expect, it } from "vitest";
import { attitude } from "./attitude";

const turn = (e: ArrayLike<number>, v: number[]): number[] =>
  [0, 1, 2].map((r) => e[r]! * v[0]! + e[4 + r]! * v[1]! + e[8 + r]! * v[2]!);
const unit = (v: number[]): number[] => v.map((x) => x / Math.hypot(...v));
const dot = (a: number[], b: number[]): number => a.reduce((s, x, k) => s + x * b[k]!, 0);

describe("conventional attitude (T-096)", () => {
  it("VN-CAT-006: the primary axis is on its target and the secondary as near its own as that allows", () => {
    const e = new Float64Array(16);
    const sun = [3e8, -1e7, 2e8];
    const earth = [-1e8, 4e7, 5e8];
    expect(attitude([0, 0, 1], [0, -1, 0], sun, earth, e)).toBe(true);
    const z = turn(e, [0, 0, 1]);
    for (let k = 0; k < 3; k++) expect(z[k]).toBeCloseTo(unit(sun)[k]!, 12);
    // -y lies in the plane of both targets, on Earth's side: the best it can do
    const y = turn(e, [0, -1, 0]);
    const s = unit(sun);
    const ideal = unit(unit(earth).map((x, k) => x - dot(unit(earth), s) * s[k]!));
    for (let k = 0; k < 3; k++) expect(y[k]).toBeCloseTo(ideal[k]!, 12);
    // a proper rotation
    const x = turn(e, [1, 0, 0]);
    expect(
      dot(x, unit([y[1]! * z[2]! - y[2]! * z[1]!, y[2]! * z[0]! - y[0]! * z[2]!, y[0]! * z[1]! - y[1]! * z[0]!])),
    ).toBeCloseTo(-1, 12);
  });

  it("VN-CAT-006: with the targets aligned, or the second unknown, the primary still holds", () => {
    const e = new Float64Array(16);
    for (const second of [
      [2, 2, 2],
      [0, 0, 0],
    ]) {
      expect(attitude([0, 1, 0], [1, 0, 0], [1, 1, 1], second, e)).toBe(true);
      const y = turn(e, [0, 1, 0]);
      for (let k = 0; k < 3; k++) expect(y[k]).toBeCloseTo(1 / Math.sqrt(3), 12);
      expect(dot(turn(e, [1, 0, 0]), y)).toBeCloseTo(0, 12);
    }
    expect(attitude([0, 1, 0], [1, 0, 0], [0, 0, 0], [1, 0, 0], e)).toBe(false);
  });
});
