import { describe, expect, it } from "vitest";
import { eclipticFromEquatorial } from "../../src/core/frames";
import { lonLatDeg, unitFromLonLatDeg, equatorialFromGalactic } from "../../src/core/sky/galactic";
import { unitFromRaDec } from "../../src/core/sky/stars";
import { mulberry32 } from "../../src/core/heliosphere";
import {
  checkProjection,
  galacticPixel,
  peakOffsetDeg,
  reproject,
  type Placement,
  type Rgb,
  type Star,
} from "./milkyway";

// T-197 (VN-SCN-007): the ESO panorama (eso0932a) is a plate carree in a frame near galactic: centred near l = 0,
// longitude rising to the left (east on the sky), north at the top, its exact placement (a rotation from the galactic
// frame) fitted from catalogue stars. It is laid on the ecliptic J2000 sky as another plate carree: column i at
// ecliptic longitude 360 (i + 0.5) / W, row j at latitude 90 - 180 (j + 0.5) / H.

/** A black source image with a small Gaussian spot (white, sub-pixel placed) at each (l, b). */
function spots(w: number, h: number, at: readonly (readonly [number, number])[], p?: Placement): Rgb {
  const rgb = new Uint8Array(w * h * 3);
  for (const [l, b] of at) {
    const [x, y] = galacticPixel(l, b, w, h, p);
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const px = Math.floor(x) + dx;
        const py = Math.floor(y) + dy;
        const v = Math.round(255 * Math.exp(-((px + 0.5 - x) ** 2 + (py + 0.5 - y) ** 2) / 2));
        const i = (py * w + ((px + w) % w)) * 3;
        rgb[i] = rgb[i + 1] = rgb[i + 2] = Math.max(rgb[i]!, v);
      }
  }
  return { width: w, height: h, rgb };
}

/** Angle, degrees, between the direction of ecliptic plate carree pixel (i, j) of a 720 x 360 image and (lam, bet). */
function offsetDeg(i: number, j: number, lam: number, bet: number): number {
  const a = unitFromLonLatDeg((i + 0.5) / 2, 90 - (j + 0.5) / 2);
  const b = unitFromLonLatDeg(lam, bet);
  return (Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!)) * 180) / Math.PI;
}

/** Brightest pixel of an RGB image, as [column, row]. */
function brightest(img: Rgb): [number, number] {
  let best = -1;
  let at = 0;
  for (let k = 0; k < img.width * img.height; k++) {
    const v = img.rgb[3 * k]! + img.rgb[3 * k + 1]! + img.rgb[3 * k + 2]!;
    if (v > best) {
      best = v;
      at = k;
    }
  }
  return [at % img.width, Math.floor(at / img.width)];
}

describe("Milky Way panorama (VN-SCN-007)", () => {
  it("VN-SCN-007: the panorama's centre is the Galactic Centre, longitude rising to the left", () => {
    expect(galacticPixel(0, 0, 6000, 3000)).toEqual([3000, 1500]);
    const [x, y] = galacticPixel(280.4652, -32.8884, 6000, 3000); // the LMC: right of centre, below the plane
    expect(x).toBeCloseTo(3000 + (79.5348 / 360) * 6000, 6);
    expect(y).toBeCloseTo(1500 + (32.8884 / 180) * 3000, 6);
    expect(galacticPixel(90, 90, 6000, 3000)[1]).toBe(0);
  });

  it("VN-SCN-007: a placement puts its centre at the middle and turns the sky about it", () => {
    const p = { l0: 3, b0: -2, roll: 0 };
    const [x, y] = galacticPixel(3, -2, 6000, 3000, p);
    expect(x).toBeCloseTo(3000, 6);
    expect(y).toBeCloseTo(1500, 6);
    // a roll leaves the centre and turns the plane: l = 90 on the plane moves off the panorama's equator by the roll
    const r = { l0: 0, b0: 0, roll: 2 };
    expect(galacticPixel(0, 0, 6000, 3000, r)[1]).toBeCloseTo(1500, 6);
    expect(Math.abs(galacticPixel(90, 0, 6000, 3000, r)[1] - 1500)).toBeCloseTo((2 / 180) * 3000, 6);
  });

  it("VN-SCN-007: a spot at the Galactic Centre lands at its ecliptic J2000 place", () => {
    const src = spots(1440, 720, [[0, 0]]);
    const out = reproject(src, 720, 360);
    // the Galactic Centre's ecliptic longitude and latitude through frames.ts (Hipparcos RA, Dec of l = b = 0)
    const [lam, bet] = lonLatDeg(eclipticFromEquatorial(unitFromRaDec(266.40499, -28.93617)));
    const [i, j] = brightest(out);
    // within the 0.5 deg output pixel (its centre is at most 0.36 deg from any point in it)
    expect(offsetDeg(i, j, lam, bet)).toBeLessThanOrEqual(0.4);
  });

  it("VN-SCN-007: a spot off the plane (the LMC) lands where its direction is", () => {
    const src = spots(1440, 720, [[280.4652, -32.8884]]);
    const out = reproject(src, 720, 360);
    const [lam, bet] = lonLatDeg(eclipticFromEquatorial(equatorialFromGalactic(unitFromLonLatDeg(280.4652, -32.8884))));
    const [i, j] = brightest(out);
    // within the 0.5 deg output pixel (its centre is at most 0.36 deg from any point in it)
    expect(offsetDeg(i, j, lam, bet)).toBeLessThanOrEqual(0.4);
  });

  it("VN-SCN-007: reprojection averages the area of each output pixel (a flat image stays flat)", () => {
    const rgb = new Uint8Array(360 * 180 * 3).fill(100);
    const out = reproject({ width: 360, height: 180, rgb }, 128, 64);
    expect(Math.min(...out.rgb)).toBe(100);
    expect(Math.max(...out.rgb)).toBe(100);
  });

  it("VN-SCN-007: the projection check fits the panorama's placement and fails a flipped image", () => {
    const rand = mulberry32(7);
    const stars: Star[] = Array.from({ length: 40 }, (_, k) => ({
      name: `s${k}`,
      l: 360 * rand(),
      b: (Math.asin(2 * rand() - 1) * 180) / Math.PI,
      mag: 4 * rand(),
    }));
    const limits = { maxShiftDeg: 3, fitMag: 4, checkMag: 2, searchDeg: 0.5, medianDeg: 0.1, maxDeg: 0.3 };
    const place = stars.map((s) => [s.l, s.b] as const);
    const good = spots(1800, 900, place);
    for (const s of stars.slice(0, 5)) expect(peakOffsetDeg(good, s.l, s.b, 1)).toBeLessThan(0.05);
    const c = checkProjection(good, stars, limits);
    expect(c.ok).toBe(true);
    for (const v of [c.placement.l0, c.placement.b0, c.placement.roll]) expect(Math.abs(v)).toBeLessThan(0.05);
    const p = { l0: 1.2, b0: -0.7, roll: 1.5 };
    const o = checkProjection(spots(1800, 900, place, p), stars, limits);
    expect(o.ok).toBe(true);
    expect(Math.abs(o.placement.l0 - p.l0)).toBeLessThan(0.05);
    expect(Math.abs(o.placement.b0 - p.b0)).toBeLessThan(0.05);
    expect(Math.abs(o.placement.roll - p.roll)).toBeLessThan(0.05);
    expect(o.maxDeg).toBeLessThan(0.1);
    // l rising to the right
    const flipped = spots(
      1800,
      900,
      place.map(([l, b]) => [-l, b] as const),
    );
    expect(checkProjection(flipped, stars, limits).ok).toBe(false);
  });

  it("VN-SCN-007: reprojection honours the fitted placement", () => {
    const p = { l0: 2, b0: -1, roll: 1.5 };
    for (const [l, b] of [
      [0, 0],
      [90, 0],
      [280.4652, -32.8884],
    ] as const) {
      const src = spots(1440, 720, [[l, b]], p);
      const [lam, bet] = lonLatDeg(eclipticFromEquatorial(equatorialFromGalactic(unitFromLonLatDeg(l, b))));
      const [i, j] = brightest(reproject(src, 720, 360, p));
      expect(offsetDeg(i, j, lam, bet)).toBeLessThanOrEqual(0.4);
    }
  });
});
