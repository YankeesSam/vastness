import { BODIES, type BodyId } from "./constants.ts";

// VN-SCN-011: the Lagrange points of a primary-secondary pair at an instant. The collinear points L1..L3 are the roots
// of the circular restricted three-body equation for the pair's mass ratio mu = m / (M + m), on the line through
// the pair, scaled by their instantaneous separation about their barycentre; L4 (ahead of the secondary) and L5
// (behind it) are the equilateral points in the pair's instantaneous orbital plane (from the relative position and
// velocity). VN-INF-013: Hill radius r (m / 3M)^(1/3) and Laplace's sphere of influence r (m / M)^(2/5). Pure.

/** dU/dx along the x axis in the rotating frame (units of separation, barycentre at 0, primary at -mu). */
function axial(x: number, mu: number): number {
  const a = x + mu;
  const b = x - 1 + mu;
  return x - ((1 - mu) * a) / Math.abs(a) ** 3 - (mu * b) / Math.abs(b) ** 3;
}

function axialSlope(x: number, mu: number): number {
  return 1 + (2 * (1 - mu)) / Math.abs(x + mu) ** 3 + (2 * mu) / Math.abs(x - 1 + mu) ** 3;
}

function newton(x0: number, mu: number): number {
  let x = x0;
  for (let i = 0; i < 50; i++) {
    const dx = axial(x, mu) / axialSlope(x, mu);
    x -= dx;
    if (Math.abs(dx) < 1e-15) break;
  }
  return x;
}

/** L1, L2, L3 as distances from the barycentre along the primary-to-secondary line, in units of the separation. */
export function collinearPoints(mu: number): [number, number, number] {
  const h = Math.cbrt(mu / 3);
  return [newton(1 - mu - h, mu), newton(1 - mu + h, mu), newton(-1 - (5 * mu) / 12, mu)];
}

/**
 * L1..L5 positions (same frame as the states) into out[o..o+14], 3 per point in order, from the primary's and the
 * secondary's states (x, y, z km, vx, vy, vz km/s at po and so) and mu = m / (M + m).
 */
export function lagrangePoints(
  primary: ArrayLike<number>,
  secondary: ArrayLike<number>,
  mu: number,
  out: Float64Array,
  o = 0,
  po = 0,
  so = 0,
): Float64Array {
  const rx = secondary[so]! - primary[po]!;
  const ry = secondary[so + 1]! - primary[po + 1]!;
  const rz = secondary[so + 2]! - primary[po + 2]!;
  const vx = secondary[so + 3]! - primary[po + 3]!;
  const vy = secondary[so + 4]! - primary[po + 4]!;
  const vz = secondary[so + 5]! - primary[po + 5]!;
  const d = Math.hypot(rx, ry, rz);
  const ux = rx / d;
  const uy = ry / d;
  const uz = rz / d;
  // orbit normal h = r x v, then y = h x u (in the plane, along the motion)
  let hx = ry * vz - rz * vy;
  let hy = rz * vx - rx * vz;
  let hz = rx * vy - ry * vx;
  const hn = Math.hypot(hx, hy, hz);
  hx /= hn;
  hy /= hn;
  hz /= hn;
  const wx = hy * uz - hz * uy;
  const wy = hz * ux - hx * uz;
  const wz = hx * uy - hy * ux;
  const bx = primary[po]! + mu * rx;
  const by = primary[po + 1]! + mu * ry;
  const bz = primary[po + 2]! + mu * rz;
  const c = collinearPoints(mu);
  for (let i = 0; i < 3; i++) {
    out[o + 3 * i] = bx + c[i]! * d * ux;
    out[o + 3 * i + 1] = by + c[i]! * d * uy;
    out[o + 3 * i + 2] = bz + c[i]! * d * uz;
  }
  const along = (0.5 - mu) * d;
  const across = (Math.sqrt(3) / 2) * d;
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? across : -across;
    out[o + 9 + 3 * i] = bx + along * ux + s * wx;
    out[o + 10 + 3 * i] = by + along * uy + s * wy;
    out[o + 11 + 3 * i] = bz + along * uz + s * wz;
  }
  return out;
}

export interface LagrangePair {
  name: string;
  primary: BodyId;
  /** The secondary's bodies, combined at their GM-weighted centre (Earth with the Moon for Sun-Earth). */
  secondary: readonly BodyId[];
  /** m / (M + m). */
  mu: number;
  /** The points drawn (1..5). */
  points: readonly number[];
}

const gm = (id: BodyId): number => BODIES[id].gmKm3S2;

function pair(name: string, primary: BodyId, secondary: readonly BodyId[], points: readonly number[]): LagrangePair {
  const m = secondary.reduce((s, id) => s + gm(id), 0);
  return { name, primary, secondary, mu: m / (gm(primary) + m), points };
}

/** VN-SCN-011: the pairs whose points are drawn. */
export const LAGRANGE_PAIRS: readonly LagrangePair[] = [
  pair("Sun-Earth", 10, [399, 301], [1, 2, 3, 4, 5]),
  pair("Earth-Moon", 399, [301], [1, 2, 3, 4, 5]),
  pair("Sun-Jupiter", 10, [599], [4, 5]),
];

/** The GM-weighted centre of states (6 per body at offsets) into out[0..5]. */
export function combineStates(
  states: ArrayLike<number>,
  offsets: readonly number[],
  gms: readonly number[],
  out: Float64Array,
): Float64Array {
  out.fill(0, 0, 6);
  let total = 0;
  for (let i = 0; i < offsets.length; i++) {
    const w = gms[i]!;
    total += w;
    for (let k = 0; k < 6; k++) out[k]! += w * states[offsets[i]! + k]!;
  }
  for (let k = 0; k < 6; k++) out[k]! /= total;
  return out;
}

/** Hill sphere radius: r (m / 3M)^(1/3), r the distance from the primary, m and M (or their GM) the masses. */
export function hillRadius(r: number, m: number, M: number): number {
  return r * Math.cbrt(m / (3 * M));
}

/** Laplace's sphere of influence: r (m / M)^(2/5). */
export function sphereOfInfluence(r: number, m: number, M: number): number {
  return r * (m / M) ** 0.4;
}

export interface HillBody {
  id: BodyId;
  primary: BodyId;
}

/** VN-INF-013: the bodies whose Hill spheres are shown: the planets about the Sun, the Moon about Earth. */
export const HILL_BODIES: readonly HillBody[] = ([199, 299, 399, 301, 499, 599, 699, 799, 899] as const).map((id) => ({
  id,
  primary: id === 301 ? 399 : 10,
}));

/** Hill radius and sphere of influence of a HILL_BODIES body at distance r (km) from its primary. */
export function gravityReach(b: HillBody, r: number): { hillKm: number; soiKm: number } {
  return { hillKm: hillRadius(r, gm(b.id), gm(b.primary)), soiKm: sphereOfInfluence(r, gm(b.id), gm(b.primary)) };
}

export interface Whereabouts {
  /** The HILL_BODIES body whose Hill sphere (the smallest containing one) the object is inside; null: the Sun's domain. */
  inside: BodyId | null;
  /** The nearest Lagrange point the object is nearer to than to either body of its pair, with its distance. */
  lagrange: { pair: string; point: number; km: number } | null;
}

const lpScratch = { l: new Float64Array(15), sec: new Float64Array(6), states: new Float64Array(18) };

/**
 * VN-INF-013: where an object stands among the gravity of the planets, from its position (x, y, z km) and a lookup of
 * the bodies' states in the same frame (null where unknown; such a body is passed over).
 */
export function whereabouts(pos: ArrayLike<number>, stateOf: (id: BodyId) => ArrayLike<number> | null): Whereabouts {
  const dist = (s: ArrayLike<number>) => Math.hypot(pos[0]! - s[0]!, pos[1]! - s[1]!, pos[2]! - s[2]!);
  let inside: BodyId | null = null;
  let best = Infinity;
  for (const b of HILL_BODIES) {
    const s = stateOf(b.id);
    const q = stateOf(b.primary);
    if (!s || !q) continue;
    const r = Math.hypot(s[0]! - q[0]!, s[1]! - q[1]!, s[2]! - q[2]!);
    const h = hillRadius(r, gm(b.id), gm(b.primary));
    if (dist(s) < h && h < best) {
      best = h;
      inside = b.id;
    }
  }
  let lagrange: Whereabouts["lagrange"] = null;
  const { l, sec, states } = lpScratch;
  for (const pair of LAGRANGE_PAIRS) {
    const ids = [pair.primary, ...pair.secondary];
    const got = ids.map(stateOf);
    if (got.some((s) => s === null)) continue;
    got.forEach((s, i) => {
      for (let k = 0; k < 6; k++) states[6 * i + k] = s![k]!;
    });
    combineStates(
      states,
      pair.secondary.map((_, i) => 6 * (i + 1)),
      pair.secondary.map(gm),
      sec,
    );
    lagrangePoints(states, sec, pair.mu, l);
    const near = Math.min(dist(got[0]!), dist(got[1]!));
    for (const n of pair.points) {
      const km = Math.hypot(pos[0]! - l[3 * (n - 1)]!, pos[1]! - l[3 * (n - 1) + 1]!, pos[2]! - l[3 * (n - 1) + 2]!);
      if (km < near && (lagrange === null || km < lagrange.km)) lagrange = { pair: pair.name, point: n, km };
    }
  }
  return { inside, lagrange };
}

/** VN-INF-014: per HILL_BODIES body, distance minus Hill radius (km; NaN where unknown) and a bound on its rate (km/s). */
export interface HillSample {
  g: Float64Array;
  rate: Float64Array;
}

/** One HillSample from an object's state (x, y, z km, vx, vy, vz km/s) and the bodies' states in the same frame. */
export function hillSigned(craft: ArrayLike<number>, stateOf: (id: BodyId) => ArrayLike<number> | null): HillSample {
  const g = new Float64Array(HILL_BODIES.length).fill(NaN);
  const rate = new Float64Array(HILL_BODIES.length).fill(NaN);
  HILL_BODIES.forEach((b, k) => {
    const s = stateOf(b.id);
    const q = stateOf(b.primary);
    if (!s || !q) return;
    const r = Math.hypot(s[0]! - q[0]!, s[1]! - q[1]!, s[2]! - q[2]!);
    const R = hillRadius(r, gm(b.id), gm(b.primary));
    g[k] = Math.hypot(craft[0]! - s[0]!, craft[1]! - s[1]!, craft[2]! - s[2]!) - R;
    // the distance changes no faster than the relative speed; the radius no faster than R / r times the body's speed
    // about its primary
    const vRel = Math.hypot(craft[3]! - s[3]!, craft[4]! - s[4]!, craft[5]! - s[5]!);
    const vBody = Math.hypot(s[3]! - q[3]!, s[4]! - q[4]!, s[5]! - q[5]!);
    rate[k] = vRel + (R / r) * vBody;
  });
  return { g, rate };
}

export interface HillCrossing {
  /** TDB seconds since J2000. */
  t: number;
  body: BodyId;
  entering: boolean;
}

export interface HillScan {
  /** The Hill spheres the object is inside at the first time with data. */
  startInside: BodyId[];
  /** In time order. */
  crossings: HillCrossing[];
}

/** Longest step between samples, s (VN-INF-014: at most a day). */
export const CROSSING_MAX_STEP_S = 86_400;
/** Crossing times are refined to this, s. */
export const CROSSING_TOLERANCE_S = 60;

/**
 * VN-INF-014: each time an object's track entered or left a HILL_BODIES Hill sphere between start and end. Samples
 * are at most a day apart and closer near a sphere (90 % of the time the nearest sphere's edge could be reached
 * at the sampled rates), so a short pass is not stepped over; each sign change is refined by bisection. A sample of
 * null (no data) breaks the track: the scan restarts after it without counting a crossing across the gap.
 */
export async function scanCrossings(
  sample: (t: number) => Promise<HillSample | null>,
  start: number,
  end: number,
  onProgress?: (fraction: number) => Promise<void> | void,
): Promise<HillScan> {
  const n = HILL_BODIES.length;
  const out: HillScan = { startInside: [], crossings: [] };
  let prev: HillSample | null = null;
  let tPrev = start;
  let first = true;
  let t = start;
  let count = 0;
  for (;;) {
    const cur = await sample(t);
    if (cur) {
      if (first) {
        for (let k = 0; k < n; k++) if (cur.g[k]! < 0) out.startInside.push(HILL_BODIES[k]!.id);
        first = false;
      }
      if (prev) {
        for (let k = 0; k < n; k++) {
          const a = prev.g[k]!;
          const b = cur.g[k]!;
          if (!(a < 0 !== b < 0) || Number.isNaN(a) || Number.isNaN(b)) continue;
          let lo = tPrev;
          let hi = t;
          while (hi - lo > CROSSING_TOLERANCE_S) {
            const mid = (lo + hi) / 2;
            const m = await sample(mid);
            if (!m || Number.isNaN(m.g[k]!)) break;
            if (m.g[k]! < 0 === a < 0) lo = mid;
            else hi = mid;
          }
          out.crossings.push({ t: (lo + hi) / 2, body: HILL_BODIES[k]!.id, entering: b < 0 });
        }
      }
    }
    if (t >= end) break;
    let step = CROSSING_MAX_STEP_S;
    if (cur) {
      for (let k = 0; k < n; k++) {
        const g = Math.abs(cur.g[k]!);
        const r = cur.rate[k]!;
        if (r > 0) step = Math.min(step, Math.max(CROSSING_TOLERANCE_S, (0.9 * g) / r));
      }
    }
    prev = cur;
    tPrev = t;
    t = Math.min(end, t + step);
    if (onProgress && ++count % 200 === 0) await onProgress((t - start) / (end - start));
  }
  out.crossings.sort((x, y) => x.t - y.t);
  return out;
}
