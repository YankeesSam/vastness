// T-197 (VN-SCN-007): the maths that lays the ESO Milky Way panorama (eso0932a, S. Brunier, CC BY 4.0) on the
// ecliptic J2000 sky. The panorama is a plate carree in a frame close to galactic: its centre near the Galactic
// Centre, longitude rising to the left (east on the sky, as seen from inside), north along the top row. Its frame is
// not exactly galactic: measured against the Bright Star Catalogue, its centre sits a few degrees from l = b = 0 and
// its equator is tilted against the galactic plane. So the panorama's frame is a rotation of the galactic frame
// (Placement: the galactic l, b of its centre and a roll about that direction), fitted from the catalogue's stars
// (checkProjection); the fit's residuals must be small, so a flip, a scale error or a projection other than plate
// carree fails the build. The output is a plate carree in ecliptic J2000: column i at longitude 360 (i + 0.5) / W,
// row j at latitude 90 - 180 (j + 0.5) / H, which MilkyWay.tsx reads back from the view direction.

import { equatorialFromEcliptic } from "../../src/core/frames.ts";
import { galacticFromEquatorial, unitFromLonLatDeg } from "../../src/core/sky/galactic.ts";

/** An 8-bit RGB image, rows top to bottom. */
export interface Rgb {
  width: number;
  height: number;
  rgb: Uint8Array;
}

const D = Math.PI / 180;

/**
 * The panorama's frame against the galactic frame, degrees: its centre (x axis) at galactic (l0, b0), then turned by
 * `roll` about that axis. The galactic-to-panorama rotation is (Rz(l0) Ry(-b0) Rx(roll)) transposed.
 */
export interface Placement {
  l0: number;
  b0: number;
  roll: number;
}

export const CENTRED: Placement = { l0: 0, b0: 0, roll: 0 };

/** Row-major rotation from galactic unit vectors to the panorama's frame. */
export function placementMatrix(p: Placement): Float64Array {
  const [cz, sz] = [Math.cos(p.l0 * D), Math.sin(p.l0 * D)];
  const [cy, sy] = [Math.cos(-p.b0 * D), Math.sin(-p.b0 * D)];
  const [cx, sx] = [Math.cos(p.roll * D), Math.sin(p.roll * D)];
  // R = Rz Ry Rx (panorama to galactic)
  const r = [
    cz * cy,
    cz * sy * sx - sz * cx,
    cz * sy * cx + sz * sx,
    sz * cy,
    sz * sy * sx + cz * cx,
    sz * sy * cx - cz * sx,
    -sy,
    cy * sx,
    cy * cx,
  ];
  const m = new Float64Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[3 * i + j] = r[3 * j + i]!;
  return m;
}

/** Continuous pixel position (pixel centres at k + 0.5) of a galactic unit vector, given placementMatrix `m`. */
export function pixelOf(g: ArrayLike<number>, m: Float64Array, w: number, h: number): [number, number] {
  const x = m[0]! * g[0]! + m[1]! * g[1]! + m[2]! * g[2]!;
  const y = m[3]! * g[0]! + m[4]! * g[1]! + m[5]! * g[2]!;
  const z = m[6]! * g[0]! + m[7]! * g[1]! + m[8]! * g[2]!;
  const lon = Math.atan2(y, x) / D; // -180..180, 0 at the centre
  const lat = Math.asin(Math.max(-1, Math.min(1, z))) / D;
  return [w * (0.5 - lon / 360), h * (0.5 - lat / 180)];
}

/** Continuous pixel position of galactic (l, b) degrees in a w x h panorama. */
export function galacticPixel(l: number, b: number, w: number, h: number, p: Placement = CENTRED): [number, number] {
  return pixelOf(unitFromLonLatDeg(l, b), placementMatrix(p), w, h);
}

/** Bilinear sample of channel c at continuous pixel (x, y): wraps in x, clamps in y. */
function sample(img: Rgb, x: number, y: number, c: number): number {
  const { width: w, height: h, rgb } = img;
  const fx = x - 0.5;
  const fy = Math.min(h - 1, Math.max(0, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const xa = ((x0 % w) + w) % w;
  const xb = (xa + 1) % w;
  const ya = y0;
  const yb = Math.min(h - 1, y0 + 1);
  const p = (xx: number, yy: number) => rgb[(yy * w + xx) * 3 + c]!;
  return (1 - ty) * ((1 - tx) * p(xa, ya) + tx * p(xb, ya)) + ty * ((1 - tx) * p(xa, yb) + tx * p(xb, yb));
}

/**
 * The panorama laid on an ecliptic J2000 plate carree of outW x outH. Each output pixel averages a `n` x `n` grid of
 * bilinear samples spread over its area (the source is about 3x finer at 2048 wide), so stars do not alias away.
 */
export function reproject(src: Rgb, outW: number, outH: number, p: Placement = CENTRED, n = 3): Rgb {
  const out = new Uint8Array(outW * outH * 3);
  const m = placementMatrix(p);
  const ecl = new Float64Array(3);
  const eq = new Float64Array(3);
  const gal = new Float64Array(3);
  const acc = [0, 0, 0];
  for (let j = 0; j < outH; j++) {
    for (let i = 0; i < outW; i++) {
      acc[0] = acc[1] = acc[2] = 0;
      for (let sj = 0; sj < n; sj++) {
        const lat = (90 - (180 * (j + (sj + 0.5) / n)) / outH) * D;
        for (let si = 0; si < n; si++) {
          const lon = ((360 * (i + (si + 0.5) / n)) / outW) * D;
          ecl[0] = Math.cos(lat) * Math.cos(lon);
          ecl[1] = Math.cos(lat) * Math.sin(lon);
          ecl[2] = Math.sin(lat);
          galacticFromEquatorial(equatorialFromEcliptic(ecl, eq), gal);
          const [x, y] = pixelOf(gal, m, src.width, src.height);
          for (let c = 0; c < 3; c++) acc[c]! += sample(src, x, y, c);
        }
      }
      const o = (j * outW + i) * 3;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(acc[c]! / (n * n));
    }
  }
  return { width: outW, height: outH, rgb: out };
}

/** Rec. 709 luminance of the panorama, one float per pixel. */
function luminance(img: Rgb): Float32Array {
  const out = new Float32Array(img.width * img.height);
  for (let k = 0; k < out.length; k++)
    out[k] = 0.2126 * img.rgb[3 * k]! + 0.7152 * img.rgb[3 * k + 1]! + 0.0722 * img.rgb[3 * k + 2]!;
  return out;
}

/** A luminance grid with x wrapping and y clamped. */
class Grid {
  readonly w: number;
  readonly h: number;
  readonly v: Float32Array;
  constructor(w: number, h: number, v: Float32Array) {
    this.w = w;
    this.h = h;
    this.v = v;
  }
  at(x: number, y: number): number {
    const yy = Math.min(this.h - 1, Math.max(0, y));
    return this.v[yy * this.w + (((x % this.w) + this.w) % this.w)]!;
  }
  /** Sum over the (2r + 1)^2 pixels around (x, y): a star's disc, not one noisy pixel. */
  disc(x: number, y: number, r: number): number {
    let s = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) s += this.at(x + dx, y + dy);
    return s;
  }
  /** Each pixel the largest of the (2r + 1)^2 around it, so a coarse step does not step over a star. */
  dilate(r: number): Grid {
    // separable: along rows, then along columns
    const rows = new Float32Array(this.v.length);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        let m = 0;
        for (let dx = -r; dx <= r; dx++) m = Math.max(m, this.at(x + dx, y));
        rows[y * this.w + x] = m;
      }
    const across = new Grid(this.w, this.h, rows);
    const out = new Float32Array(this.v.length);
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        let m = 0;
        for (let dy = -r; dy <= r; dy++) m = Math.max(m, across.at(x, y + dy));
        out[y * this.w + x] = m;
      }
    return new Grid(this.w, this.h, out);
  }
}

/**
 * Signed offset, degrees (along the panorama's longitude, positive to the left; along its latitude, positive up),
 * from where placement `p` puts (l, b) to the brightness peak within `searchDeg`: the brightest 5 x 5 disc, then the
 * centroid of the 5 x 5 pixels around it above the window's darkest value.
 */
function peakOffsetIn(g: Grid, l: number, b: number, searchDeg: number, p: Placement): [number, number] {
  const { w, h } = g;
  const [px, py] = galacticPixel(l, b, w, h, p);
  const ppd = h / 180;
  const r = Math.max(1, Math.round(searchDeg * ppd));
  const cx = Math.floor(px);
  const cy = Math.floor(py);
  let best = -1;
  let bx = cx;
  let by = cy;
  let floor = Infinity;
  for (let y = Math.max(0, cy - r); y <= Math.min(h - 1, cy + r); y++)
    for (let x = cx - r; x <= cx + r; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      const v = g.disc(x, y, 2);
      if (v > best) {
        best = v;
        bx = x;
        by = y;
      }
      floor = Math.min(floor, g.at(x, y));
    }
  let sw = 0;
  let sx = 0;
  let sy = 0;
  for (let y = Math.max(0, by - 2); y <= Math.min(h - 1, by + 2); y++)
    for (let x = bx - 2; x <= bx + 2; x++) {
      const v = g.at(x, y) - floor;
      sw += v;
      sx += v * (x + 0.5);
      sy += v * (y + 0.5);
    }
  const fx = sw > 0 ? sx / sw : bx + 0.5;
  const fy = sw > 0 ? sy / sw : by + 0.5;
  return [-(fx - px) / ppd, -(fy - py) / ppd];
}

/** Angular offset, degrees, from where `p` puts (l, b) to the panorama's brightness peak near it. */
export function peakOffsetDeg(img: Rgb, l: number, b: number, searchDeg: number, p: Placement = CENTRED): number {
  const g = new Grid(img.width, img.height, luminance(img));
  return offsetDeg(g, l, b, searchDeg, p);
}

function offsetDeg(g: Grid, l: number, b: number, searchDeg: number, p: Placement): number {
  const [dl, db] = peakOffsetIn(g, l, b, searchDeg, p);
  const lat = 90 - (180 * galacticPixel(l, b, g.w, g.h, p)[1]) / g.h;
  return Math.hypot(dl * Math.cos(lat * D), db);
}

const median = (v: readonly number[]): number => {
  const s = [...v].sort((a, b) => a - b);
  const m = s.length;
  return m === 0 ? Number.NaN : m % 2 ? s[(m - 1) / 2]! : (s[m / 2 - 1]! + s[m / 2]!) / 2;
};

export interface Star {
  name: string;
  l: number;
  b: number;
  mag: number;
}

export interface ProjectionCheck {
  ok: boolean;
  placement: Placement;
  /** Median and largest offset of a checked star's peak from its place under the fitted placement, degrees. */
  medianDeg: number;
  maxDeg: number;
  offsets: { name: string; deg: number }[];
}

export interface CheckLimits {
  /** Each placement angle is searched within this of 0, degrees. */
  maxShiftDeg: number;
  /** Stars to this magnitude place the panorama; the brighter `checkMag` ones are then checked one by one. */
  fitMag: number;
  checkMag: number;
  /** Radius around a checked star's place its peak is looked for in, degrees. */
  searchDeg: number;
  medianDeg: number;
  maxDeg: number;
}

/**
 * Fits the panorama's placement from catalogue stars (galactic l, b, magnitude) and checks it. The placement
 * maximises the stars' summed brightness in the panorama (each weighted 10^(-0.2 mag)): a grid over all three angles
 * at about 4 pixels on a dilated image, then two finer grids on 3 x 3 discs. Each star brighter than `checkMag` is
 * then found near its fitted place. ok when no angle sits on the edge of the search and the offsets are within the
 * limits.
 */
export function checkProjection(img: Rgb, stars: readonly Star[], limits: CheckLimits): ProjectionCheck {
  const { width: w, height: h } = img;
  const ppd = h / 180;
  const g = new Grid(w, h, luminance(img));
  const fit = stars.filter((s) => s.mag <= limits.fitMag);
  const vec = fit.map((s) => unitFromLonLatDeg(s.l, s.b));
  const wt = fit.map((s) => 10 ** (-0.2 * s.mag));

  const score = (p: Placement, grid: Grid, r: number): number => {
    const m = placementMatrix(p);
    let s = 0;
    for (let k = 0; k < vec.length; k++) {
      const [x, y] = pixelOf(vec[k]!, m, w, h);
      s += wt[k]! * (r ? grid.disc(Math.floor(x), Math.floor(y), r) : grid.at(Math.floor(x), Math.floor(y)));
    }
    return s;
  };
  const search = (c: Placement, half: number, step: number, grid: Grid, r: number): Placement => {
    let best = c;
    let top = -1;
    const n = Math.round(half / step);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (let k = -n; k <= n; k++) {
          const p = { l0: c.l0 + i * step, b0: c.b0 + j * step, roll: c.roll + k * step };
          const s = score(p, grid, r);
          if (s > top) {
            top = s;
            best = p;
          }
        }
    return best;
  };

  const coarseStep = 4 / ppd;
  const coarse = search(CENTRED, limits.maxShiftDeg, coarseStep, g.dilate(3), 0);
  const medium = search(coarse, 2 * coarseStep, coarseStep / 8, g, 1);
  const p = search(medium, coarseStep / 4, coarseStep / 32, g, 1);
  const placement = { l0: round3(p.l0), b0: round3(p.b0), roll: round3(p.roll) };

  const offsets = stars
    .filter((s) => s.mag <= limits.checkMag)
    .map((s) => ({ name: s.name, deg: offsetDeg(g, s.l, s.b, limits.searchDeg, placement) }));
  const medianDeg = median(offsets.map((o) => o.deg));
  const maxDeg = Math.max(0, ...offsets.map((o) => o.deg));
  const edge = limits.maxShiftDeg - coarseStep;
  const inside = Math.abs(coarse.l0) < edge && Math.abs(coarse.b0) < edge && Math.abs(coarse.roll) < edge;
  return {
    ok: inside && medianDeg <= limits.medianDeg && maxDeg <= limits.maxDeg,
    placement,
    medianDeg,
    maxDeg,
    offsets,
  };
}

const round3 = (x: number): number => Math.round(x * 1000) / 1000 + 0;
