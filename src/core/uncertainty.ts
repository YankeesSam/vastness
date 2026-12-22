import { AU_KM, BODIES } from "./constants.ts";
import { elementsToState } from "./ephem/elements.ts";
import { stateToConic } from "./ephem/illustrative.ts";
import { SECONDS_PER_DAY, tdbFromJd } from "./time/scales.ts";

// T-278 (VN-SCN-026): how well an orbit is known, as a cloud of orbits. The deviations of the six orbital elements are
// drawn (seeded) from the JPL Small-Body Database covariance at its epoch, and each sample is carried to time t on its
// two-body orbit. The planets' pull moves the real orbit away from the epoch's ellipse, so the deviations are applied
// to the conic the object is on at t (from its Horizons state): the cloud is always centred on the object, and only the
// growth of its spread is two-body. A close pass by a planet changes the spread by far more than that, so an object's
// cloud is given only between such passes (`from`, `until`). Units km, s, rad; ecliptic J2000.
//
// JPL also fits non-gravitational accelerations, which correlate with the elements. Where they are a plain inverse
// square push (Apophis) they are sampled too: the radial one, A1, is a slightly weaker Sun, so each sample still moves
// on a Kepler orbit, and the transverse one, A2 (the Yarkovsky effect), a steady drift of its period. Leaving A1 out
// makes Apophis' 2029 spread some twenty times too wide. A comet's outgassing law is not that simple: its samples carry
// the elements' own covariance only, which can overstate the spread.

/** One object of public/neo/uncertainty.json, written by tools/neo (uncertainty.ts). */
export interface UncertaintyOrbit {
  /** Horizons ID. */
  id: number;
  name: string;
  /** JPL's orbit solution number. */
  orbit_id: string;
  /** First and last observation used (the arc), calendar dates as SBDB gives them. */
  first_obs: string;
  last_obs: string;
  /** Epoch of the elements and the covariance. */
  epoch_jd_tdb: number;
  e: number;
  q_au: number;
  tp_jd_tdb: number;
  node_deg: number;
  peri_deg: number;
  i_deg: number;
  /**
   * Covariance of e, q (au), tp (days), node, peri, i (deg), then with `a1` also A1 and A2 (au/day^2): the upper
   * triangle by rows, 21 or 36 values.
   */
  cov: number[];
  /** The fitted A1 (au/day^2 at 1 au, inverse square), where the covariance holds A1 and A2. */
  a1?: number;
  /** UTC calendar dates of close planet passes: the cloud is given only after `from` and before `until`. */
  from?: string;
  until?: string;
}

export interface UncertaintyFile {
  source: string;
  credit: string;
  retrieved: string;
  objects: UncertaintyOrbit[];
}

export interface OrbitCloud {
  n: number;
  /**
   * Per sample: de, dq (km), dtp (s), dnode, dperi, di (rad), dP (s; 0 on an open orbit), dmu (km^3/s^2) and the
   * drift of its perihelion time (s per s^2 since the epoch).
   */
  delta: Float64Array;
  /** Perihelion time (TDB seconds since J2000) and period (s; Infinity on an open orbit) at the epoch. */
  tp: number;
  period: number;
  epoch: number;
}

const MU = BODIES[10].gmKm3S2;
const DEG = Math.PI / 180;
const TWO_PI = 2 * Math.PI;
/** Values per sample in OrbitCloud.delta. */
export const STRIDE = 9;
/** An acceleration in au/day^2 at 1 au, inverse square, as a GM in km^3/s^2. */
const GM_PER_A = AU_KM ** 3 / SECONDS_PER_DAY ** 2;

/** mulberry32: a small seeded generator, uniform in [0, 1). */
function uniform(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lower-triangular factor L (by rows) with L L^T the covariance `cov` (upper triangle by rows). Factored as a
 * correlation matrix, since the variances span many orders of magnitude. Throws where it is not a covariance.
 */
export function covarianceFactor(cov: readonly number[]): Float64Array {
  const n = cov.length === 21 ? 6 : 8;
  if (cov.length !== (n * (n + 1)) / 2) throw new RangeError(`covariance: ${cov.length} values, not 21 or 36`);
  const C = new Float64Array(n * n);
  let k = 0;
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) C[n * i + j] = C[n * j + i] = cov[k++]!;
  const s = Float64Array.from({ length: n }, (_, i) => Math.sqrt(C[(n + 1) * i]!));
  if (!s.every((x) => x > 0 && Number.isFinite(x))) throw new RangeError("covariance: a variance is not positive");
  const L = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let x = C[n * i + j]! / (s[i]! * s[j]!);
      for (let m = 0; m < j; m++) x -= L[n * i + m]! * L[n * j + m]!;
      if (i === j) {
        // strongly correlated elements leave a pivot near 0, which rounding can take just below
        if (!(x > -1e-9)) throw new RangeError("covariance: not positive semidefinite");
        L[n * i + i] = Math.sqrt(Math.max(0, x));
      } else L[n * i + j] = L[n * j + j]! > 0 ? x / L[n * j + j]! : 0;
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) L[n * i + j]! *= s[i]!;
  return L;
}

const periodOf = (qKm: number, e: number, mu: number): number =>
  e < 1 ? TWO_PI * Math.sqrt((qKm / (1 - e)) ** 3 / mu) : Infinity;

/** Signed remainder of x by whole turns, in [-pi, pi]. */
const turn = (x: number): number => x - TWO_PI * Math.round(x / TWO_PI);

/**
 * JPL's elements are osculating about the Sun's full GM. The same state at the epoch on the conic about GM `mu` (an
 * ellipse): e, q (km), time from the epoch to perihelion (s, nearest), node, periapsis, inclination.
 */
function reosculate(e: number, q: number, tp: number, node: number, peri: number, i: number, mu: number): number[] {
  const a = q / (1 - e);
  const s = new Float64Array(6);
  elementsToState(a, e, i, node, peri, -tp * Math.sqrt(MU / a ** 3), MU, s, 0);
  const c = stateToConic(s, mu);
  return [c[1]!, c[0]! * (1 - c[1]!), -turn(c[5]!) / Math.sqrt(mu / c[0]! ** 3), c[3]!, c[4]!, c[2]!];
}

/** `n` orbits drawn from the object's covariance; the same object and seed give the same orbits. */
export function sampleOrbits(o: UncertaintyOrbit, n: number, seed = o.id): OrbitCloud {
  const L = covarianceFactor(o.cov);
  const dim = Math.sqrt(L.length);
  if ((dim === 8) !== (o.a1 !== undefined)) throw new RangeError(`${o.name}: a1 and its covariance go together`);
  if (o.a1 !== undefined && !(o.e < 1)) throw new RangeError(`${o.name}: A1 on an open orbit`);
  const next = uniform(seed);
  const unit = [1, AU_KM, SECONDS_PER_DAY, DEG, DEG, DEG, 1, 1];
  const delta = new Float64Array(STRIDE * n);
  const z = new Float64Array(dim);
  const x = new Float64Array(8);
  const q = o.q_au * AU_KM;
  const epoch = tdbFromJd(o.epoch_jd_tdb);
  const tp = tdbFromJd(o.tp_jd_tdb);
  const mu = MU - (o.a1 ?? 0) * GM_PER_A;
  const period = periodOf(q, o.e, MU);
  const wide = o.a1 !== undefined;
  const at = (d: Float64Array, m: number): number[] =>
    reosculate(
      o.e + d[0]!,
      q + d[1]!,
      tp - epoch + d[2]!,
      o.node_deg * DEG + d[3]!,
      o.peri_deg * DEG + d[4]!,
      o.i_deg * DEG + d[5]!,
      m,
    );
  const base = wide ? at(x, mu) : null;
  for (let k = 0; k < n; k++) {
    for (let i = 0; i < dim; i += 2) {
      const r = Math.sqrt(-2 * Math.log(1 - next()));
      const a = TWO_PI * next();
      z[i] = r * Math.cos(a);
      z[i + 1] = r * Math.sin(a);
    }
    const d = STRIDE * k;
    for (let i = 0; i < dim; i++) {
      let sum = 0;
      for (let j = 0; j <= i; j++) sum += L[dim * i + j]! * z[j]!;
      x[i] = sum * unit[i]!;
    }
    const dmu = -x[6]! * GM_PER_A;
    if (base) {
      const c = at(x, mu + dmu);
      for (let i = 0; i < 6; i++) x[i] = i === 3 || i === 4 ? turn(c[i]! - base[i]!) : c[i]! - base[i]!;
    }
    for (let i = 0; i < 6; i++) delta[d + i] = x[i]!;
    const [e0, q0] = base ? [base[0]!, base[1]!] : [o.e, q];
    const p = periodOf(q0 + x[1]!, e0 + x[0]!, mu + dmu) - periodOf(q0, e0, mu);
    delta[d + 6] = Number.isFinite(p) ? p : 0;
    delta[d + 7] = dmu;
    // da/dt of a transverse inverse-square acceleration, averaged over a turn, delays perihelion by 3/4 (da/dt)/a t^2
    if (wide) delta[d + 8] = (1.5 * x[7]! * GM_PER_A) / (Math.sqrt(MU * (q / (1 - o.e)) ** 3) * (1 - o.e * o.e));
  }
  return { n, delta, tp, period, epoch };
}

// Stumpff functions c2(z) and c3(z): (1 - cos sqrt z) / z and (sqrt z - sin sqrt z) / sqrt z^3, and their
// continuation to z <= 0, so one Kepler equation serves ellipses, parabolas and hyperbolas.
function c2(z: number): number {
  if (Math.abs(z) < 1e-2) return 1 / 2 - (z / 24) * (1 - (z / 30) * (1 - (z / 56) * (1 - z / 90)));
  if (z > 0) return (1 - Math.cos(Math.sqrt(z))) / z;
  return (1 - Math.cosh(Math.sqrt(-z))) / z;
}
function c3(z: number): number {
  if (Math.abs(z) < 1e-2) return 1 / 6 - (z / 120) * (1 - (z / 42) * (1 - (z / 72) * (1 - z / 110)));
  const s = Math.sqrt(Math.abs(z));
  return z > 0 ? (s - Math.sin(s)) / (s * s * s) : (Math.sinh(s) - s) / (s * s * s);
}

const KEPLER_STEPS = 40;
const SQRT_MU = Math.sqrt(MU);

/**
 * In-plane state at dt seconds from perihelion into pf: x (toward perihelion), y, vx, vy. `sqrtMu` is the root of the
 * centre's GM; `chi` starts Newton.
 */
function fromPerihelion(q: number, e: number, dt: number, sqrtMu: number, chi: number, pf: Float64Array): void {
  const alpha = (1 - e) / q;
  const target = sqrtMu * dt;
  let x = chi;
  for (let k = 0; k < KEPLER_STEPS; k++) {
    const z = alpha * x * x;
    const step = (q * x + e * x * x * x * c3(z) - target) / (q + e * x * x * c2(z));
    x -= step;
    if (Math.abs(step) <= 1e-15 * Math.abs(x)) break;
  }
  const z = alpha * x * x;
  const u2 = x * x * c2(z);
  const u1 = x * (1 - z * c3(z));
  const r = q + e * u2;
  const h = Math.sqrt(q * (1 + e));
  pf[0] = q - u2;
  pf[1] = h * u1;
  pf[2] = (-sqrtMu * u1) / r;
  pf[3] = (sqrtMu * h * (1 - alpha * u2)) / r;
}

const nominal = new Float64Array(4);
const sample = new Float64Array(4);

/**
 * The samples' offsets from the object at TDB t, given its heliocentric state then: 3 values per sample (km) into
 * `out`, and velocity offsets (km/s) into `outV` where given. Returns the root-mean-square offset, km. Allocates
 * nothing.
 */
export function cloudOffsets(
  c: OrbitCloud,
  t: number,
  state: ArrayLike<number>,
  out: Float64Array,
  outV?: Float64Array,
): number {
  const [x, y, z, vx, vy, vz] = [state[0]!, state[1]!, state[2]!, state[3]!, state[4]!, state[5]!];
  const r = Math.hypot(x, y, z);
  let hx = y * vz - z * vy;
  let hy = z * vx - x * vz;
  let hz = x * vy - y * vx;
  const h = Math.hypot(hx, hy, hz);
  hx /= h;
  hy /= h;
  hz /= h;
  const rv = x * vx + y * vy + z * vz;
  const w = (vx * vx + vy * vy + vz * vz) / MU - 1 / r;
  let px = w * x - (rv / MU) * vx;
  let py = w * y - (rv / MU) * vy;
  let pz = w * z - (rv / MU) * vz;
  const e = Math.hypot(px, py, pz);
  px /= e;
  py /= e;
  pz /= e;
  const qx = hy * pz - hz * py;
  const qy = hz * px - hx * pz;
  const qz = hx * py - hy * px;
  const q = (h * h) / MU / (1 + e);
  const alpha = (1 - e) / q;
  // the universal anomaly from perihelion, from r . v = sqrt(mu) e U1(chi)
  const sigma = rv / SQRT_MU;
  let chi = sigma / e;
  if (alpha > 0) chi = Math.atan2(Math.sqrt(alpha) * sigma, 1 - alpha * r) / Math.sqrt(alpha);
  else if (alpha < 0) chi = Math.asinh((Math.sqrt(-alpha) * sigma) / e) / Math.sqrt(-alpha);
  const dt = (q * chi + e * chi * chi * chi * c3(alpha * chi * chi)) / SQRT_MU;
  // whole turns since the epoch's perihelion: each adds the sample's period error to its perihelion time
  const turns = Number.isFinite(c.period) ? Math.round((t - dt - c.tp) / c.period) : 0;
  const nodeLen = Math.hypot(hx, hy);
  const nx = nodeLen > 0 ? -hy / nodeLen : 1;
  const ny = nodeLen > 0 ? hx / nodeLen : 0;

  fromPerihelion(q, e, dt, SQRT_MU, chi, nominal);
  const since = t - c.epoch;
  let sum = 0;
  for (let k = 0; k < c.n; k++) {
    const d = STRIDE * k;
    const D = c.delta;
    const late = D[d + 2]! + turns * D[d + 6]! + D[d + 8]! * since * since;
    fromPerihelion(q + D[d + 1]!, e + D[d]!, dt - late, Math.sqrt(MU + D[d + 7]!), chi, sample);
    // the turn of the orbit's axes: node about the ecliptic pole, inclination about the node, periapsis about h
    const di = D[d + 5]!;
    const dw = D[d + 4]!;
    const ox = di * nx + dw * hx;
    const oy = di * ny + dw * hy;
    const oz = D[d + 3]! + dw * hz;
    for (let m = 0; m < (outV ? 4 : 2); m += 2) {
      const a = sample[m]!;
      const b = sample[m + 1]!;
      const da = a - nominal[m]!;
      const db = b - nominal[m + 1]!;
      const sx = a * px + b * qx;
      const sy = a * py + b * qy;
      const sz = a * pz + b * qz;
      const o = m === 0 ? out : outV!;
      o[3 * k] = da * px + db * qx + oy * sz - oz * sy;
      o[3 * k + 1] = da * py + db * qy + oz * sx - ox * sz;
      o[3 * k + 2] = da * pz + db * qz + ox * sy - oy * sx;
    }
    sum += out[3 * k]! ** 2 + out[3 * k + 1]! ** 2 + out[3 * k + 2]! ** 2;
  }
  return Math.sqrt(sum / c.n);
}
