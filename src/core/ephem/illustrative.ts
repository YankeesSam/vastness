import { elementsToState } from "./elements.ts";

// VN-EPH-011, VN-EPH-007: an orbiter outside its stored span is drawn on an illustrative orbit, never at an invented
// exact position. The orbit is the two-body (Kepler) ellipse of the osculating elements at the nearest edge of the
// stored span, written into the manifest by the pipeline; the marker moves along it at that orbit's period. Pure,
// no allocation per call.

/** Osculating elements at one edge of an orbiter's stored span, relative to its parent. */
export interface IllustrativeEdge {
  /** TDB seconds since J2000 of the edge. */
  t: number;
  /** GM of the parent, km^3/s^2. */
  mu: number;
  /** a (km), e, i, node, argument of periapsis, mean anomaly (rad), at t. */
  elements: readonly [number, number, number, number, number, number];
  /** A "before" edge applies only from this time (the mission's start): before launch nothing is drawn. */
  from?: number;
}

export interface Illustrative {
  /** Edge used before the stored span (only when the orbiter was already in orbit there) and after it. */
  before?: IllustrativeEdge;
  after?: IllustrativeEdge;
}

/** Period of the illustrative orbit, s; Infinity for a hyperbola (T-241). */
export function illustrativePeriod(edge: IllustrativeEdge): number {
  const a = edge.elements[0];
  if (!(edge.elements[1] < 1)) return Infinity;
  return 2 * Math.PI * Math.sqrt((a * a * a) / edge.mu);
}

/** T-241 (VN-CAT-011): speed at infinity of a hyperbolic edge (km/s), sqrt(-mu / a); 0 for an ellipse. */
export function asymptoteSpeed(edge: IllustrativeEdge): number {
  return edge.elements[1] < 1 ? 0 : Math.sqrt(-edge.mu / edge.elements[0]);
}

const HYPERBOLIC_ITERATIONS = 60;

/**
 * T-241 (VN-CAT-011): conic elements [a, e, i, node, argument of periapsis, mean anomaly] (km, rad) of a state about a
 * centre of GM `mu`. An ellipse as stateToElements gives it; a hyperbola (an interstellar visitor) with a < 0 and the
 * hyperbolic mean anomaly M = e sinh H - H, not wrapped. Throws on a parabola or a degenerate state.
 */
export function stateToConic(state: ArrayLike<number>, mu: number): Float64Array {
  const [x, y, z, vx, vy, vz] = [state[0]!, state[1]!, state[2]!, state[3]!, state[4]!, state[5]!];
  const r = Math.hypot(x, y, z);
  const v2 = vx * vx + vy * vy + vz * vz;
  const hx = y * vz - z * vy;
  const hy = z * vx - x * vz;
  const hz = x * vy - y * vx;
  const h = Math.hypot(hx, hy, hz);
  if (!(r > 0) || !(h > 0)) throw new RangeError("degenerate state");
  const rv = x * vx + y * vy + z * vz;
  const ex = ((v2 - mu / r) * x - rv * vx) / mu;
  const ey = ((v2 - mu / r) * y - rv * vy) / mu;
  const ez = ((v2 - mu / r) * z - rv * vz) / mu;
  const e = Math.hypot(ex, ey, ez);
  const a = 1 / (2 / r - v2 / mu);
  if (!(Math.abs(e - 1) > 1e-9) || !Number.isFinite(a)) throw new RangeError("parabolic state");
  const i = Math.acos(Math.max(-1, Math.min(1, hz / h)));
  const node = Math.hypot(hx, hy) > 1e-12 * h ? Math.atan2(hx, -hy) : 0;
  const nx = Math.cos(node);
  const ny = Math.sin(node);
  const mx = (-hz * ny) / h;
  const my = (hz * nx) / h;
  const mz = (hx * ny - hy * nx) / h;
  const peri = Math.atan2(ex * mx + ey * my + ez * mz, ex * nx + ey * ny);
  const nu = Math.atan2(x * mx + y * my + z * mz, x * nx + y * ny) - peri;
  const wrap = (w: number) => ((w % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let M: number;
  if (e < 1) {
    const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(nu), e + Math.cos(nu));
    M = wrap(E - e * Math.sin(E));
  } else {
    const H = 2 * Math.atanh(Math.sqrt((e - 1) / (e + 1)) * Math.tan(nu / 2));
    M = e * Math.sinh(H) - H;
  }
  return Float64Array.from([a, e, i, wrap(node), wrap(peri), M]);
}

/** State on the hyperbola of `edge` at mean anomaly M into out[o..o+5]. Newton on e sinh H - H = M, capped. */
function hyperbolicState(edge: IllustrativeEdge, M: number, out: Float64Array, o: number): void {
  const [a, e, i, node, w] = edge.elements;
  const A = -a;
  let H = Math.asinh(M / e);
  for (let k = 0; k < HYPERBOLIC_ITERATIONS; k++) {
    const dH = (M - (e * Math.sinh(H) - H)) / (e * Math.cosh(H) - 1);
    H += dH;
    if (Math.abs(dH) < 1e-14 * Math.max(1, Math.abs(H))) break;
  }
  const ch = Math.cosh(H);
  const sh = Math.sinh(H);
  const sq = Math.sqrt(e * e - 1);
  const xp = A * (e - ch);
  const yp = A * sq * sh;
  const Hdot = Math.sqrt(edge.mu / (A * A * A)) / (e * ch - 1);
  const vxp = -A * sh * Hdot;
  const vyp = A * sq * ch * Hdot;
  const cw = Math.cos(w);
  const sw = Math.sin(w);
  const cW = Math.cos(node);
  const sW = Math.sin(node);
  const cI = Math.cos(i);
  const sI = Math.sin(i);
  const px = cw * cW - sw * sW * cI;
  const py = cw * sW + sw * cW * cI;
  const pz = sw * sI;
  const qx = -sw * cW - cw * sW * cI;
  const qy = -sw * sW + cw * cW * cI;
  const qz = cw * sI;
  out[o] = px * xp + qx * yp;
  out[o + 1] = py * xp + qy * yp;
  out[o + 2] = pz * xp + qz * yp;
  out[o + 3] = px * vxp + qx * vyp;
  out[o + 4] = py * vxp + qy * vyp;
  out[o + 5] = pz * vxp + qz * vyp;
}

/** The edge that applies at t outside a stored span [start, end], or undefined (inside, or no edge on that side). */
export function edgeFor(
  ill: Illustrative | undefined,
  coverage: { start: number; end: number } | null,
  t: number,
): IllustrativeEdge | undefined {
  if (!ill || !coverage) return undefined;
  if (t > coverage.end) return ill.after;
  if (t < coverage.start) return ill.before && !(t < (ill.before.from ?? -Infinity)) ? ill.before : undefined;
  return undefined;
}

/**
 * State on the illustrative orbit at TDB time t relative to the parent (km, km/s) into out[o..o+5]: the edge's
 * ellipse with the mean anomaly advanced at its mean motion; for a hyperbolic edge (T-241) the hyperbola, the same way.
 */
export function illustrativeState(edge: IllustrativeEdge, t: number, out: Float64Array, o = 0): void {
  const [a, e, i, node, peri, m0] = edge.elements;
  // T-241: an interstellar visitor beyond its span follows its hyperbola, which runs out along the asymptote.
  if (!(e < 1)) return hyperbolicState(edge, m0 + Math.sqrt(-edge.mu / (a * a * a)) * (t - edge.t), out, o);
  const n = Math.sqrt(edge.mu / (a * a * a));
  elementsToState(a, e, i, node, peri, m0 + n * (t - edge.t), edge.mu, out, o);
}
