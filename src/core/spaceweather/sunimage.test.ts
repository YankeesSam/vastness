import { describe, expect, it } from "vitest";
import earthRef from "../../../testdata/reference/399.json";
import { tdbFromIso } from "./cme";
import sun from "../../../data/sun.json";
import {
  blendWeights,
  earthDirection,
  imageMatrix,
  discColour,
  limbDarkening,
  LIMB_U_VISIBLE,
  nearestIndex,
  outlineRadius,
  SUN_SIDEREAL_DAYS,
} from "./sunimage";

describe("Sun image (T-104)", () => {
  it("VN-EXT-009: the image nearest the time, ends included", () => {
    const t = [0, 10, 20];
    expect(nearestIndex(t, -5)).toBe(0);
    expect(nearestIndex(t, 4)).toBe(0);
    expect(nearestIndex(t, 6)).toBe(1);
    expect(nearestIndex(t, 99)).toBe(2);
    expect(nearestIndex([], 1)).toBe(-1);
  });

  it("VN-EXT-009: the disc in front of the Sun covers its outline as seen from the camera", () => {
    const r = 695_700;
    const d = 1.2e7;
    const disc = outlineRadius(r, d);
    // the disc at d - r and the sphere's limb subtend the same angle from the camera
    expect(Math.atan(disc / (d - r))).toBeCloseTo(Math.asin(r / d), 12);
    expect(outlineRadius(r, 1e12)).toBeCloseTo(r, 0);
  });
});

const Y1990 = -315_576_000;
const Y2050 = 1_577_880_000;

describe("T-160: the Sun image on the Sun's sphere (VN-EXT-009)", () => {
  it("VN-EXT-009: Earth's heliocentric direction agrees with Horizons within 0.01 degree, 1990..2050", () => {
    const out = new Float64Array(3);
    let n = 0;
    for (const s of earthRef.samples) {
      if (s.t < Y1990 || s.t > Y2050) continue;
      earthDirection(s.t, out);
      const r = Math.hypot(s.x, s.y, s.z);
      const c = (out[0]! * s.x + out[1]! * s.y + out[2]! * s.z) / r;
      expect((Math.acos(Math.min(1, c)) * 180) / Math.PI).toBeLessThan(0.01);
      n++;
    }
    expect(n).toBeGreaterThan(10);
  });

  // scene direction of Earth (scene = ecliptic x, z, -y)
  const earthScene = (t: number) => {
    const e = earthDirection(t, new Float64Array(3));
    return [e[0]!, e[2]!, -e[1]!];
  };
  const apply = (m: Float64Array, v: number[]) =>
    [0, 1, 2].map((r) => m[3 * r]! * v[0]! + m[3 * r + 1]! * v[1]! + m[3 * r + 2]! * v[2]!);
  const ti = tdbFromIso("2024-05-09T09:24:09Z");

  it("VN-EXT-009: at the image time the observer's direction is the image centre, solar north up", () => {
    const m = imageMatrix(ti, ti, new Float64Array(9));
    const q = apply(m, earthScene(ti));
    expect(q[2]).toBeCloseTo(1, 9);
    expect(Math.hypot(q[0]!, q[1]!)).toBeLessThan(1e-9);
    // the ecliptic north pole (scene +y) is within 7.25 + 23.5 degrees of solar north: up in the image
    expect(apply(m, [0, 1, 0])[1]).toBeGreaterThan(0.85);
  });

  it("VN-EXT-009: the image turns with the Sun: half a rotation later the imaged hemisphere faces away", () => {
    const day = 86400;
    const half = imageMatrix(ti, ti + (SUN_SIDEREAL_DAYS / 2) * day, new Float64Array(9));
    expect(apply(half, earthScene(ti))[2]).toBeLessThan(-0.9);
    const full = imageMatrix(ti, ti + SUN_SIDEREAL_DAYS * day, new Float64Array(9));
    expect(apply(full, earthScene(ti))[2]).toBeGreaterThan(0.999);
    // a quarter turn carries the image centre toward the west limb as seen from the observer (solar rotation is
    // east to west across the disc, so the centre moves to +x, image right)
    const q = imageMatrix(ti, ti + (SUN_SIDEREAL_DAYS / 4) * day, new Float64Array(9));
    // invert: where is the image-time sub-observer point now? the transpose maps image coords back to scene
    const now = [0, 1, 2].map((c) => q[c]! * 0 + q[3 + c]! * 0 + q[6 + c]! * 1);
    const back = apply(imageMatrix(ti, ti, new Float64Array(9)), now);
    expect(back[0]).toBeGreaterThan(0.9);
  });
});

describe("T-204: the whole Sun from two images (VN-EXT-009, D-033)", () => {
  it("VN-EXT-009: each shipped image and its far-side companion face nearly opposite ways on the Sun", () => {
    const fronts = [...sun.images, ...(sun.visible ?? [])] as Array<{
      imageDate: string;
      back?: { imageDate: string };
    }>;
    expect(fronts.length).toBeGreaterThan(0);
    const t = tdbFromIso("2024-05-10T12:00:00Z");
    const a = new Float64Array(9);
    const b = new Float64Array(9);
    for (const f of fronts.filter((x) => x.back)) {
      imageMatrix(tdbFromIso(f.imageDate), t, a);
      imageMatrix(tdbFromIso(f.back!.imageDate), t, b);
      // the third rows are each image's centre (the observer's direction then) in today's scene axes
      const cos = a[6]! * b[6]! + a[7]! * b[7]! + a[8]! * b[8]!;
      expect(cos, f.imageDate).toBeLessThan(-0.9);
    }
  });

  it("VN-EXT-009: blend weights: one image where only it sees the point, shared across the seam, the plain Sun where neither sees it", () => {
    expect(blendWeights(1, -1)).toEqual({ front: 1, back: 0, base: 0 });
    expect(blendWeights(-1, 0.8)).toEqual({ front: 0, back: 1, base: 0 });
    expect(blendWeights(0, 0)).toEqual({ front: 0, back: 0, base: 1 });
    const mid = blendWeights(0.2, 0.2);
    expect(mid.front).toBeCloseTo(mid.back, 12);
    for (const [f, b] of [
      [0.05, 0.1],
      [0.3, 0.01],
      [0.6, 0.6],
      [0.02, -0.5],
    ] as const) {
      const w = blendWeights(f, b);
      expect(w.front + w.back + w.base).toBeCloseTo(1, 12);
      expect(Math.min(w.front, w.back, w.base)).toBeGreaterThanOrEqual(0);
    }
    // continuous: a small step in z is a small step in weight (no seam)
    let last = blendWeights(-0.01, 0.2).front;
    for (let z = 0; z <= 0.5; z += 0.005) {
      const w = blendWeights(z, 0.2 - z / 2).front;
      expect(Math.abs(w - last)).toBeLessThan(0.08);
      last = w;
    }
  });

  it("VN-EXT-009: limb darkening in visible light (linear law, u 0.6) and none for the optically thin EUV corona", () => {
    expect(limbDarkening(1, LIMB_U_VISIBLE)).toBeCloseTo(1, 12);
    expect(limbDarkening(0, LIMB_U_VISIBLE)).toBeCloseTo(0.4, 12);
    expect(limbDarkening(0.5, LIMB_U_VISIBLE)).toBeCloseTo(0.7, 12);
    expect(limbDarkening(-0.3, LIMB_U_VISIBLE)).toBeCloseTo(0.4, 12);
    expect(limbDarkening(0.2, 0)).toBe(1);
  });

  it("VN-EXT-009: the plain Sun's colour is the mean of the middle of the image's disc, not its dark surroundings", () => {
    const size = 8;
    const px = new Uint8Array(4 * size * size);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const x = ((i + 0.5) / size) * 2 - 1;
        const y = ((j + 0.5) / size) * 2 - 1;
        const inner = x * x + y * y <= 0.4 * 0.4;
        px.set(inner ? [200, 120, 40, 255] : [0, 0, 0, 255], 4 * (j * size + i));
      }
    expect(discColour(px, size, 0.8)).toEqual([200, 120, 40]);
    expect(discColour(px, size, 0)).toEqual([0, 0, 0]);
  });
});
