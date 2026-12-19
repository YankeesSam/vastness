// T-106 (VN-EXT-011): measured spacecraft attitude, sampled at build time from NAIF SPICE C-kernels (tools/spice) into
// a compact track: runs of continuous coverage, each a list of keys (time, quaternion) between which the attitude is
// the spherical linear interpolation, as SPICE interpolates type 3 C-kernels. Outside every run there is no measured
// attitude (a gap in the kernels, or beyond them) and the caller uses the conventional one (VN-CAT-006). Pure: no
// DOM, three.js or Node; evaluation allocates nothing.
//
// File format, version 1, little-endian (public/attitude/<name>.bin):
//   0  4 bytes  magic "VNAT"
//   4  u32      version (1)
//   8  i32      NAIF ID of the body frame the quaternions turn to (e.g. -31000, VG1_SC_BUS)
//   12 u32      run count R
//   16 u32      key count K
//   20 u32      0 (padding)
//   24 R x (u32 first key, u32 key count)
//   then K x f64 key time, TDB seconds past J2000, ascending
//   then K x 4 x i16 quaternion (w, x, y, z) x 32767, SPICE order: q2m(q) is the matrix taking ecliptic J2000 vectors
//        to body-frame vectors; within a run consecutive keys are on the same side (dot product >= 0).

export const ATTITUDE_MAGIC = 0x5441_4e56; // "VNAT" read little-endian
export const ATTITUDE_VERSION = 1;
const Q = 32767;

export interface AttitudeTrack {
  /** NAIF ID of the body frame. */
  frame: number;
  /** Per run, the first key and the key count. */
  runFirst: Uint32Array;
  runCount: Uint32Array;
  /** Key times, TDB s past J2000. */
  times: Float64Array;
  /** Quaternions (w, x, y, z), unit. */
  quats: Float64Array;
}

export function readAttitude(buf: ArrayBuffer): AttitudeTrack {
  const d = new DataView(buf);
  if (buf.byteLength < 24 || d.getUint32(0, true) !== ATTITUDE_MAGIC) throw new Error("not an attitude track");
  const version = d.getUint32(4, true);
  if (version !== ATTITUDE_VERSION) throw new Error(`attitude track version ${version}`);
  const frame = d.getInt32(8, true);
  const runs = d.getUint32(12, true);
  const keys = d.getUint32(16, true);
  const tAt = 24 + 8 * runs;
  const qAt = tAt + 8 * keys;
  if (buf.byteLength !== qAt + 8 * keys) throw new Error("attitude track: size");
  const runFirst = new Uint32Array(runs);
  const runCount = new Uint32Array(runs);
  for (let r = 0; r < runs; r++) {
    runFirst[r] = d.getUint32(24 + 8 * r, true);
    runCount[r] = d.getUint32(28 + 8 * r, true);
    if (runCount[r]! < 2 || runFirst[r]! + runCount[r]! > keys) throw new Error("attitude track: run");
  }
  const times = new Float64Array(keys);
  const quats = new Float64Array(4 * keys);
  for (let k = 0; k < keys; k++) {
    times[k] = d.getFloat64(tAt + 8 * k, true);
    let n = 0;
    for (let c = 0; c < 4; c++) {
      const v = d.getInt16(qAt + 8 * k + 2 * c, true) / Q;
      quats[4 * k + c] = v;
      n += v * v;
    }
    n = Math.sqrt(n);
    for (let c = 0; c < 4; c++) quats[4 * k + c]! /= n;
  }
  return { frame, runFirst, runCount, times, quats };
}

/** The run holding t, or -1. */
export function attitudeRun(track: AttitudeTrack, t: number): number {
  const { runFirst, runCount, times } = track;
  let lo = 0;
  let hi = runFirst.length - 1;
  if (hi < 0 || !(t >= times[runFirst[0]!]!)) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[runFirst[mid]!]! <= t) lo = mid;
    else hi = mid - 1;
  }
  return t <= times[runFirst[lo]! + runCount[lo]! - 1]! ? lo : -1;
}

/** The measured attitude at t (TDB s past J2000) into q (w, x, y, z); false (q untouched) outside every run. */
export function attitudeAt(track: AttitudeTrack, t: number, q: Float64Array): boolean {
  const r = attitudeRun(track, t);
  if (r < 0) return false;
  const { times, quats } = track;
  let lo = track.runFirst[r]!;
  let hi = lo + track.runCount[r]! - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const f = (t - times[lo]!) / (times[hi]! - times[lo]!);
  const a = 4 * lo;
  const b = 4 * hi;
  let dot = 0;
  for (let c = 0; c < 4; c++) dot += quats[a + c]! * quats[b + c]!;
  const sign = dot < 0 ? -1 : 1;
  dot = Math.min(1, Math.abs(dot));
  const th = Math.acos(dot);
  let ka = 1 - f;
  let kb = f;
  if (th > 1e-9) {
    const s = Math.sin(th);
    ka = Math.sin((1 - f) * th) / s;
    kb = Math.sin(f * th) / s;
  }
  kb *= sign;
  let n = 0;
  for (let c = 0; c < 4; c++) {
    const v = ka * quats[a + c]! + kb * quats[b + c]!;
    q[c] = v;
    n += v * v;
  }
  n = Math.sqrt(n);
  for (let c = 0; c < 4; c++) q[c]! /= n;
  return true;
}

/**
 * T-258 (VN-CAM-007): discrete pointing (a camera's pointing at each image): the key nearest t within `tol` seconds
 * (the earlier on a tie), its quaternion into q; -1 (q untouched) when none is that near. Runs play no part.
 */
export function nearestKeyAt(track: AttitudeTrack, t: number, tol: number, q: Float64Array): number {
  const { times, quats } = track;
  const n = times.length;
  if (n === 0 || !(t >= times[0]! - tol && t <= times[n - 1]! + tol)) return -1;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const dl = Math.abs(t - times[lo]!);
  const dh = Math.abs(times[hi]! - t);
  const k = dh < dl ? hi : lo;
  if (!(Math.min(dl, dh) <= tol)) return -1;
  for (let c = 0; c < 4; c++) q[c] = quats[4 * k + c]!;
  return k;
}

/** Encodes runs of keys (times ascending; quaternions w, x, y, z) as a version 1 track. */
export function writeAttitude(
  frame: number,
  runs: { times: ArrayLike<number>; quats: ArrayLike<number> }[],
): Uint8Array {
  const keys = runs.reduce((n, r) => n + r.times.length, 0);
  const out = new ArrayBuffer(24 + 8 * runs.length + 16 * keys);
  const d = new DataView(out);
  d.setUint32(0, ATTITUDE_MAGIC, true);
  d.setUint32(4, ATTITUDE_VERSION, true);
  d.setInt32(8, frame, true);
  d.setUint32(12, runs.length, true);
  d.setUint32(16, keys, true);
  const tAt = 24 + 8 * runs.length;
  const qAt = tAt + 8 * keys;
  let k = 0;
  runs.forEach((run, r) => {
    if (run.times.length < 2) throw new Error("attitude run with fewer than 2 keys");
    d.setUint32(24 + 8 * r, k, true);
    d.setUint32(28 + 8 * r, run.times.length, true);
    let prev: number[] | null = null;
    for (let i = 0; i < run.times.length; i++, k++) {
      if (k > 0 && !(run.times[i]! > d.getFloat64(tAt + 8 * (k - 1), true)))
        throw new Error("attitude keys out of order");
      d.setFloat64(tAt + 8 * k, run.times[i]!, true);
      let q = [0, 1, 2, 3].map((c) => run.quats[4 * i + c]!);
      if (prev && q.reduce((s, v, c) => s + v * prev![c]!, 0) < 0) q = q.map((v) => -v);
      prev = q;
      q.forEach((v, c) => d.setInt16(qAt + 8 * k + 2 * c, Math.round(v * Q), true));
    }
  });
  return new Uint8Array(out);
}

/** What the app reads of public/attitude/index.json (written by tools/spice/build.ts). */
export interface AttitudeIndexFile {
  tolerance_deg: number;
  credit: string;
  craft: Record<
    string,
    {
      file: string;
      ids: number[];
      body_frame: string;
      /** Model axis to body axis, twice: the fixed turn from the model to the body frame. */
      turn: { primary: { model: number[]; body: number[] }; secondary: { model: number[]; body: number[] } };
      /** Covered spans, TDB s past J2000. */
      runs: [number, number][];
      note: string;
      /** T-258 (VN-CAM-007): a camera's pointing at each of its images, where the C-kernels have it. */
      pointing?: PointingEntry;
    }
  >;
}

/** One instrument to ride along with: its field of view in its own frame, from its SPICE IK kernel. */
export interface RideInstrument {
  /** Short key, e.g. "issna". */
  id: string;
  name: string;
  /** The SPICE frame of the field of view (boresight +Z). */
  frame: string;
  /** Row-major rotation from the pointing track's frame to this instrument's frame. */
  turn: number[][];
  boresight: number[];
  /** The corners of the field of view in the instrument frame (any length). */
  corners: number[][];
}

export interface PointingEntry {
  file: string;
  /** The frame the track's quaternions turn to (from ecliptic J2000). */
  frame: string;
  /** An image's pointing holds this many seconds either side of it (CKGP's tolerance). */
  tolerance_s: number;
  /** First and last image of each C-kernel (an encounter), TDB s past J2000. */
  spans: [number, number][];
  instruments: RideInstrument[];
  note: string;
}

export type AttitudeEntry = AttitudeIndexFile["craft"][string];

/** The index entry for a catalog ID, or null. */
export function attitudeEntry(index: AttitudeIndexFile, id: number): AttitudeEntry | null {
  for (const e of Object.values(index.craft)) if (e.ids.includes(id)) return e;
  return null;
}

/** Whether a measured attitude exists at t (TDB s past J2000). */
export function attitudeCovers(entry: AttitudeEntry, t: number): boolean {
  const runs = entry.runs;
  let lo = 0;
  let hi = runs.length - 1;
  if (hi < 0 || t < runs[0]![0]) return false;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (runs[mid]![0] <= t) lo = mid;
    else hi = mid - 1;
  }
  return t <= runs[lo]![1];
}
