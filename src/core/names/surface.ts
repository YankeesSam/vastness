// T-103 (VN-EXT-008): which surface feature names to show on a body and where, from the IAU/USGS gazetteer
// (public/names). Pure; allocates nothing per call.

/** Name, planetocentric latitude and east longitude (degrees), diameter (km), 1 for a landing site. */
export type SurfaceFeature = [name: string, lat: number, lon: number, diameterKm: number, site: 0 | 1];

export interface NamesFile {
  /** Horizons ID of the body. */
  id: number;
  source: string;
  /** UTC date. */
  retrieved: string;
  credit: string;
  /** Largest first. */
  features: SurfaceFeature[];
}

/** Features and their unit vectors in the body-fixed frame (x prime meridian, z north). */
export interface SurfaceNames {
  readonly n: number;
  readonly names: readonly string[];
  readonly unit: Float64Array;
  /** Diameter used for the size test, km: a landing site counts as SITE_KM across. Largest first. */
  readonly sizeKm: Float64Array;
}

/** A landing site is metres across but shown like a crater this size, km. */
export const SITE_KM = 25;
/** A feature is named once it spans this many pixels. */
export const MIN_FEATURE_PX = 16;
/** Names appear once the body's drawn radius is at least this, px. */
export const MIN_BODY_PX = 90;
/** Features this near the limb (cosine of the angle from the sub-camera direction at the feature) are left out. */
export const MIN_FACING = 0.25;

const DEG = Math.PI / 180;

export function surfaceNames(f: Pick<NamesFile, "features">): SurfaceNames {
  const size = (x: SurfaceFeature): number => (x[4] ? Math.max(x[3], SITE_KM) : x[3]);
  const list = [...f.features].sort((a, b) => size(b) - size(a));
  const unit = new Float64Array(3 * list.length);
  list.forEach(([, lat, lon], i) => {
    const c = Math.cos(lat * DEG);
    unit[3 * i] = c * Math.cos(lon * DEG);
    unit[3 * i + 1] = c * Math.sin(lon * DEG);
    unit[3 * i + 2] = Math.sin(lat * DEG);
  });
  return { n: list.length, names: list.map((x) => x[0]), unit, sizeKm: Float64Array.from(list, size) };
}

/** Results of visibleNames: feature indices (largest first) and camera-relative scene positions, km. */
export interface VisibleNames {
  readonly index: Int32Array;
  readonly pos: Float64Array;
  count: number;
}

export function createVisibleNames(capacity: number): VisibleNames {
  return { index: new Int32Array(capacity), pos: new Float64Array(3 * capacity), count: 0 };
}

/**
 * The features that face the camera and span at least MIN_FEATURE_PX, largest first, up to the capacity of `out`.
 * `axes` is the body-fixed to ecliptic matrix (row-major, rotation.ts); `centre` the body's centre relative to the
 * camera in the scene frame, km; `radiusKm` the drawn radius and `trueRadiusKm` the true one (exaggerated scale
 * enlarges the features with the body); `pxPerRad` pixels per radian of view angle.
 */
export function visibleNames(
  s: SurfaceNames,
  axes: ArrayLike<number>,
  centre: ArrayLike<number>,
  radiusKm: number,
  trueRadiusKm: number,
  pxPerRad: number,
  out: VisibleNames,
): void {
  const scale = radiusKm / trueRadiusKm;
  const cx = centre[0]!;
  const cy = centre[1]!;
  const cz = centre[2]!;
  // The nearest surface point: no feature can look bigger than from there, and they are sorted by size.
  const nearest = Math.hypot(cx, cy, cz) - radiusKm;
  out.count = 0;
  if (!(nearest > 0)) return;
  const cap = out.index.length;
  for (let i = 0; i < s.n && out.count < cap; i++) {
    const sizePx = s.sizeKm[i]! * scale * pxPerRad;
    if (sizePx < MIN_FEATURE_PX * nearest) return;
    const u = s.unit[3 * i]!;
    const v = s.unit[3 * i + 1]!;
    const w = s.unit[3 * i + 2]!;
    const ex = axes[0]! * u + axes[1]! * v + axes[2]! * w;
    const ey = axes[3]! * u + axes[4]! * v + axes[5]! * w;
    const ez = axes[6]! * u + axes[7]! * v + axes[8]! * w;
    // ecliptic to scene: (x, z, -y), frames.ts
    const x = cx + radiusKm * ex;
    const y = cy + radiusKm * ez;
    const z = cz - radiusKm * ey;
    const d = Math.hypot(x, y, z);
    if (sizePx < MIN_FEATURE_PX * d) continue;
    const facing = -(ex * x + ez * y - ey * z) / d;
    if (facing < MIN_FACING) continue;
    const k = out.count++;
    out.index[k] = i;
    out.pos[3 * k] = x;
    out.pos[3 * k + 1] = y;
    out.pos[3 * k + 2] = z;
  }
}
