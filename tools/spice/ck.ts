// T-106 (VN-EXT-011): C-kernel pointing from a DAF, types 1 (T-258), 2 and 3, following NAIF's "CK Required Reading" and the
// SPICELIB routines CKR01/CKE01, CKR02/CKE02 and CKR03/CKE03 (no CSPICE). Times are encoded SCLK ticks; the result is the
// quaternion of the C-matrix, the rotation taking vectors from the segment's reference frame to the instrument frame,
// in SPICE's order (w, x, y, z). With a tolerance of zero: a time in a gap of a segment has no pointing from it.

import type { Daf } from "./daf.ts";

/** NAIF built-in inertial frame IDs that matter here. */
export const FRAME = { J2000: 1, B1950: 2, ECLIPJ2000: 17, ECLIPB1950: 18 } as const;

export interface CkSegment {
  inst: number;
  ref: number;
  type: number;
  /** Coverage, encoded SCLK ticks. */
  start: number;
  stop: number;
  /** The times of its pointing records, ticks, ascending. */
  times: Float64Array;
  /**
   * The pointing at `ticks` into q (w, x, y, z), or -1 when this segment has none there. Otherwise the index of the
   * interpolation interval (type 3) or record (type 2) used, so callers can tell where coverage is continuous.
   */
  evaluate(ticks: number, q: Float64Array): number;
}

/** The C-matrix of a SPICE quaternion (Q2M), row-major into out. */
export function q2m(q: ArrayLike<number>, out: Float64Array = new Float64Array(9)): Float64Array {
  const [w, x, y, z] = [q[0]!, q[1]!, q[2]!, q[3]!];
  out[0] = 1 - 2 * (y * y + z * z);
  out[1] = 2 * (x * y - w * z);
  out[2] = 2 * (x * z + w * y);
  out[3] = 2 * (x * y + w * z);
  out[4] = 1 - 2 * (x * x + z * z);
  out[5] = 2 * (y * z - w * x);
  out[6] = 2 * (x * z - w * y);
  out[7] = 2 * (y * z + w * x);
  out[8] = 1 - 2 * (x * x + y * y);
  return out;
}

/** The unit quaternion (w >= 0) of a row-major rotation matrix (M2Q, Shepperd's method). */
export function m2q(m: ArrayLike<number>, out: Float64Array = new Float64Array(4)): Float64Array {
  const t = m[0]! + m[4]! + m[8]!;
  let w: number, x: number, y: number, z: number;
  if (t >= m[0]! && t >= m[4]! && t >= m[8]!) {
    const s = 2 * Math.sqrt(1 + t);
    w = s / 4;
    x = (m[7]! - m[5]!) / s;
    y = (m[2]! - m[6]!) / s;
    z = (m[3]! - m[1]!) / s;
  } else if (m[0]! >= m[4]! && m[0]! >= m[8]!) {
    const s = 2 * Math.sqrt(1 + m[0]! - m[4]! - m[8]!);
    w = (m[7]! - m[5]!) / s;
    x = s / 4;
    y = (m[1]! + m[3]!) / s;
    z = (m[2]! + m[6]!) / s;
  } else if (m[4]! >= m[8]!) {
    const s = 2 * Math.sqrt(1 - m[0]! + m[4]! - m[8]!);
    w = (m[2]! - m[6]!) / s;
    x = (m[1]! + m[3]!) / s;
    y = s / 4;
    z = (m[5]! + m[7]!) / s;
  } else {
    const s = 2 * Math.sqrt(1 - m[0]! - m[4]! + m[8]!);
    w = (m[3]! - m[1]!) / s;
    x = (m[2]! + m[6]!) / s;
    y = (m[5]! + m[7]!) / s;
    z = s / 4;
  }
  const k = (w < 0 ? -1 : 1) / Math.hypot(w, x, y, z);
  out[0] = w * k;
  out[1] = x * k;
  out[2] = y * k;
  out[3] = z * k;
  return out;
}

/** Quaternion product a b (Hamilton, w first): the rotation b then a for C-matrices, q2m(ab) = q2m(a) q2m(b). */
export function qmul(
  a: ArrayLike<number>,
  b: ArrayLike<number>,
  out: Float64Array = new Float64Array(4),
): Float64Array {
  const [aw, ax, ay, az] = [a[0]!, a[1]!, a[2]!, a[3]!];
  const [bw, bx, by, bz] = [b[0]!, b[1]!, b[2]!, b[3]!];
  out[0] = aw * bw - ax * bx - ay * by - az * bz;
  out[1] = aw * bx + ax * bw + ay * bz - az * by;
  out[2] = aw * by - ax * bz + ay * bw + az * bx;
  out[3] = aw * bz + ax * by - ay * bx + az * bw;
  return out;
}

/**
 * Spherical linear interpolation from a (f = 0) to b (f = 1) along the shorter arc, which is what CKE03's
 * axis-angle interpolation of C-matrices does.
 */
export function slerp(a: ArrayLike<number>, b: ArrayLike<number>, f: number, out: Float64Array): Float64Array {
  let d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!;
  const sign = d < 0 ? -1 : 1;
  d = Math.min(1, Math.abs(d));
  const th = Math.acos(d);
  let ka: number, kb: number;
  if (th < 1e-9) {
    ka = 1 - f;
    kb = f;
  } else {
    const s = Math.sin(th);
    ka = Math.sin((1 - f) * th) / s;
    kb = Math.sin(f * th) / s;
  }
  kb *= sign;
  for (let i = 0; i < 4; i++) out[i] = ka * a[i]! + kb * b[i]!;
  const n = Math.hypot(out[0]!, out[1]!, out[2]!, out[3]!);
  for (let i = 0; i < 4; i++) out[i]! /= n;
  return out;
}

/** The rotation angle, radians, between two unit quaternions (sign-blind). */
export function qangle(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const d = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!);
  return 2 * Math.acos(Math.min(1, d));
}

/** The last index i with a[i] <= x, or -1. */
function floorIndex(a: Float64Array, x: number): number {
  let lo = 0;
  let hi = a.length - 1;
  if (!(a.length > 0) || x < a[0]!) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (a[mid]! <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function read(daf: Daf, from: number, n: number): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = daf.word(from + i);
  return out;
}

function type3(daf: Daf, base: Omit<CkSegment, "times" | "evaluate">, av: boolean, begin: number, end: number) {
  const nint = daf.word(end - 1);
  const n = daf.word(end);
  const psiz = av ? 7 : 4;
  const size = n * psiz + n + Math.floor((n - 1) / 100) + nint + Math.floor((nint - 1) / 100) + 2;
  if (!(n >= 1 && nint >= 1) || size !== end - begin + 1) throw new Error(`CK type 3: size ${end - begin + 1}`);
  const recs = read(daf, begin, n * psiz);
  const times = read(daf, begin + n * psiz, n);
  const starts = read(daf, begin + n * psiz + n + Math.floor((n - 1) / 100), nint);
  const a = new Float64Array(4);
  const b = new Float64Array(4);
  const quat = (i: number, out: Float64Array) => {
    for (let k = 0; k < 4; k++) out[k] = recs[i * psiz + k]!;
    return out;
  };
  const evaluate = (t: number, q: Float64Array): number => {
    if (!(t >= base.start && t <= base.stop)) return -1;
    const i = floorIndex(times, t);
    if (i < 0) return -1;
    const k = floorIndex(starts, t);
    if (k < 0) return -1;
    if (times[i] === t) {
      quat(i, q);
      return k;
    }
    // t lies between records i and i + 1; both must belong to interval k (the one t is in)
    if (i + 1 >= n || times[i]! < starts[k]! || (k + 1 < nint && times[i + 1]! >= starts[k + 1]!)) return -1;
    slerp(quat(i, a), quat(i + 1, b), (t - times[i]!) / (times[i + 1]! - times[i]!), q);
    return k;
  };
  return { ...base, times, evaluate };
}

/** Type 1: discrete pointing instances (quaternions, angular velocity optional), each valid only at its own time. */
function type1(daf: Daf, base: Omit<CkSegment, "times" | "evaluate">, av: boolean, begin: number, end: number) {
  const n = daf.word(end);
  const psiz = av ? 7 : 4;
  if (!(n >= 1) || n * psiz + n + Math.floor((n - 1) / 100) + 1 !== end - begin + 1)
    throw new Error(`CK type 1: size ${end - begin + 1}`);
  const recs = read(daf, begin, n * psiz);
  const times = read(daf, begin + n * psiz, n);
  const evaluate = (t: number, q: Float64Array): number => {
    const i = floorIndex(times, t);
    if (i < 0 || times[i] !== t) return -1;
    for (let k = 0; k < 4; k++) q[k] = recs[i * psiz + k]!;
    return i;
  };
  return { ...base, times, evaluate };
}

function type2(daf: Daf, base: Omit<CkSegment, "times" | "evaluate">, begin: number, end: number) {
  const size = end - begin + 1;
  let n = Math.floor(size / 10);
  while (n > 0 && 10 * n + Math.floor((n - 1) / 100) > size) n--;
  if (!(n >= 1) || 10 * n + Math.floor((n - 1) / 100) !== size) throw new Error(`CK type 2: size ${size}`);
  const recs = read(daf, begin, 8 * n);
  const starts = read(daf, begin + 8 * n, n);
  const stops = read(daf, begin + 9 * n, n);
  const q0 = new Float64Array(4);
  const r = new Float64Array(4);
  const evaluate = (t: number, q: Float64Array): number => {
    if (!(t >= base.start && t <= base.stop)) return -1;
    const i = floorIndex(starts, t);
    if (i < 0 || t > stops[i]!) return -1;
    for (let k = 0; k < 4; k++) q0[k] = recs[8 * i + k]!;
    const wx = recs[8 * i + 4]!;
    const wy = recs[8 * i + 5]!;
    const wz = recs[8 * i + 6]!;
    const w = Math.hypot(wx, wy, wz);
    // the instrument frame turns at the constant rate av (reference frame axes) for (t - start) x seconds per tick
    const angle = w * (t - starts[i]!) * recs[8 * i + 7]!;
    if (!(w > 0) || angle === 0) {
      q.set(q0);
      return i;
    }
    const s = Math.sin(angle / 2) / w;
    // C(t) = C0 R^T, R the vector rotation by angle about av: q(t) = q0 conj(r)
    r[0] = Math.cos(angle / 2);
    r[1] = -wx * s;
    r[2] = -wy * s;
    r[3] = -wz * s;
    qmul(q0, r, q);
    return i;
  };
  return { ...base, times: starts, evaluate };
}

/** The C-kernel segments of a DAF, in file order. */
export function ckSegments(daf: Daf): CkSegment[] {
  const id = daf.idword === "DAF/CK" || daf.idword === "NAIF/DAF";
  if (!id || daf.nd !== 2 || daf.ni !== 6) throw new Error(`not a C-kernel: ${daf.idword}`);
  return daf.arrays.map(({ dc, ic }) => {
    const [inst, ref, type, av, begin, end] = ic as [number, number, number, number, number, number];
    const base = { inst, ref, type, start: dc[0]!, stop: dc[1]! };
    if (type === 1) return type1(daf, base, av === 1, begin, end);
    if (type === 3) return type3(daf, base, av === 1, begin, end);
    if (type === 2) return type2(daf, base, begin, end);
    throw new Error(`CK type ${type} is not supported (instrument ${inst})`);
  });
}

export interface Pointing {
  segment: CkSegment;
  /** Interval (type 3) or record (type 2) within the segment. */
  piece: number;
}

/**
 * The pointing of `inst` at `ticks` into q (CKGP with zero tolerance): the last segment in `segments` (file order,
 * later files after earlier ones) for the instrument that has pointing there; null when none does.
 */
export function pointing(segments: CkSegment[], inst: number, ticks: number, q: Float64Array): Pointing | null {
  for (let s = segments.length - 1; s >= 0; s--) {
    const seg = segments[s]!;
    if (seg.inst !== inst) continue;
    const piece = seg.evaluate(ticks, q);
    if (piece >= 0) return { segment: seg, piece };
  }
  return null;
}

/**
 * T-258: CKGP with a tolerance, for discrete (type 1) pointing: of the records of `inst` within `tol` ticks of
 * `ticks`, the one nearest (the earlier on a tie), searched from the last segment back as SPICE does; its pointing
 * into q and its time. Null when there is none.
 */
export function pointingNear(
  segments: CkSegment[],
  inst: number,
  ticks: number,
  tol: number,
  q: Float64Array,
): { segment: CkSegment; ticks: number } | null {
  for (let s = segments.length - 1; s >= 0; s--) {
    const seg = segments[s]!;
    if (seg.inst !== inst || ticks < seg.start - tol || ticks > seg.stop + tol) continue;
    if (seg.type !== 1) {
      if (tol !== 0) throw new Error(`a tolerance is read only for type 1 (segment of type ${seg.type})`);
      if (seg.evaluate(ticks, q) >= 0) return { segment: seg, ticks };
      continue;
    }
    const i = floorIndex(seg.times, ticks);
    let best = -1;
    if (i >= 0 && ticks - seg.times[i]! <= tol) best = i;
    if (i + 1 < seg.times.length && seg.times[i + 1]! - ticks <= tol)
      if (best < 0 || seg.times[i + 1]! - ticks < ticks - seg.times[best]!) best = i + 1;
    if (best < 0) continue;
    seg.evaluate(seg.times[best]!, q);
    return { segment: seg, ticks: seg.times[best]! };
  }
  return null;
}
