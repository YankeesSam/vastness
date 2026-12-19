// T-106 (VN-EXT-011): a spacecraft's C-kernel pointing as a compact attitude track (src/core/attitude/track.ts).
// Every pointing record of the instrument is evaluated (CKGP semantics, so segment priority holds), turned into the
// rotation from ecliptic J2000, and grouped into runs where one interpolation interval of one segment covers
// consecutive records; gaps stay gaps. Each run is then thinned to the fewest keys whose spherical interpolation stays
// within the tolerance of every record left out, and the result is checked after quantization.

import { attitudeAt, readAttitude, writeAttitude } from "../../src/core/attitude/track.ts";
import { m2q, pointing, qangle, qmul, slerp, type CkSegment } from "./ck.ts";
import { fromEclipJ2000 } from "./frames.ts";
import type { Sclk } from "./sclk.ts";

export interface Run {
  /** TDB s past J2000, ascending. */
  times: Float64Array;
  /** (w, x, y, z) per record: the rotation from ecliptic J2000 to the body frame; neighbours on the same side. */
  quats: Float64Array;
}

/** Every record of `inst` as runs of continuous coverage, in ecliptic J2000. */
export function sampleRuns(segments: CkSegment[], inst: number, sclk: Sclk): Run[] {
  const all = segments.filter((s) => s.inst === inst).flatMap((s) => Array.from(s.times));
  all.sort((a, b) => a - b);
  const ticks = all.filter((t, i) => i === 0 || t !== all[i - 1]);
  const toRef = new Map<number, Float64Array>();
  const q = new Float64Array(4);
  const out = new Float64Array(4);
  const runs: Run[] = [];
  let times: number[] = [];
  let quats: number[] = [];
  let piece: unknown = null;
  const close = () => {
    if (times.length >= 2) runs.push({ times: Float64Array.from(times), quats: Float64Array.from(quats) });
    times = [];
    quats = [];
  };
  for (const t of ticks) {
    const p = pointing(segments, inst, t, q);
    const id = p ? `${segments.indexOf(p.segment)}:${p.piece}` : null;
    if (id !== piece) close();
    piece = id;
    if (!p) continue;
    let m = toRef.get(p.segment.ref);
    if (!m) toRef.set(p.segment.ref, (m = m2q(fromEclipJ2000(p.segment.ref))));
    // C(body <- ecliptic) = C(body <- ref) M(ref <- ecliptic)
    qmul(q, m, out);
    const n = quats.length;
    const flip =
      n > 0 &&
      out[0]! * quats[n - 4]! + out[1]! * quats[n - 3]! + out[2]! * quats[n - 2]! + out[3]! * quats[n - 1]! < 0;
    for (let c = 0; c < 4; c++) quats.push(flip ? -out[c]! : out[c]!);
    times.push(sclk.toEt(t));
  }
  close();
  return runs;
}

/**
 * T-258: every record of `inst` in discrete (type 1) segments, one run per segment, in ecliptic J2000. Each record
 * holds only at its own time (the caller applies a tolerance); there is nothing to interpolate or thin.
 */
export function sampleRecords(segments: CkSegment[], inst: number, sclk: Sclk): Run[] {
  const q = new Float64Array(4);
  const out = new Float64Array(4);
  return segments
    .filter((s) => s.inst === inst)
    .map((seg) => {
      if (seg.type !== 1) throw new Error(`instrument ${inst}: segment type ${seg.type}, not discrete`);
      const m = m2q(fromEclipJ2000(seg.ref));
      const times = new Float64Array(seg.times.length);
      const quats = new Float64Array(4 * seg.times.length);
      seg.times.forEach((t, i) => {
        seg.evaluate(t, q);
        qmul(q, m, out);
        quats.set(out, 4 * i);
        times[i] = sclk.toEt(t);
      });
      return { times, quats };
    });
}

/** The largest angle, radians, between the records strictly between i and j and the interpolation from i to j. */
function spanError(run: Run, i: number, j: number, a: Float64Array, b: Float64Array, s: Float64Array): number {
  const { times, quats } = run;
  for (let c = 0; c < 4; c++) {
    a[c] = quats[4 * i + c]!;
    b[c] = quats[4 * j + c]!;
  }
  let worst = 0;
  for (let m = i + 1; m < j; m++) {
    slerp(a, b, (times[m]! - times[i]!) / (times[j]! - times[i]!), s);
    worst = Math.max(worst, qangle(s, quats.subarray(4 * m, 4 * m + 4)));
  }
  return worst;
}

/** The run thinned to keys whose interpolation is within `tol` radians of every record (greedy, each span checked). */
export function thin(run: Run, tol: number): Run {
  const n = run.times.length;
  const a = new Float64Array(4);
  const b = new Float64Array(4);
  const s = new Float64Array(4);
  const ok = (i: number, j: number) => spanError(run, i, j, a, b, s) <= tol;
  const keys = [0];
  let i = 0;
  while (i < n - 1) {
    // grow the span by doubling, then bisect between the last span that held and the first that did not
    let good = i + 1;
    let step = 2;
    while (i + step < n && ok(i, i + step)) {
      good = i + step;
      step *= 2;
    }
    let bad = Math.min(i + step, n - 1) + (i + step < n ? 0 : 1);
    while (bad - good > 1) {
      const mid = (good + bad) >> 1;
      if (ok(i, mid)) good = mid;
      else bad = mid;
    }
    keys.push(good);
    i = good;
  }
  return {
    times: Float64Array.from(keys, (k) => run.times[k]!),
    quats: Float64Array.from(keys.flatMap((k) => Array.from(run.quats.subarray(4 * k, 4 * k + 4)))),
  };
}

export interface Track {
  bytes: Uint8Array;
  runs: number;
  keys: number;
  records: number;
  /** Largest angle, degrees, between the encoded track and any record. */
  maxErrorDeg: number;
  /** First and last covered instants, TDB s past J2000. */
  start: number;
  stop: number;
}

/** The encoded track of the runs at `tolDeg`, with its error against every record measured after decoding. */
export function buildTrack(frame: number, runs: Run[], tolDeg: number, quantDeg = 0.01, thinning = true): Track {
  const tol = ((tolDeg - quantDeg) * Math.PI) / 180;
  const thinned = thinning ? runs.map((r) => thin(r, tol)) : runs;
  const bytes = writeAttitude(frame, thinned);
  const back = readAttitude(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
  const q = new Float64Array(4);
  let worst = 0;
  let records = 0;
  for (const r of runs)
    for (let k = 0; k < r.times.length; k++, records++) {
      if (!attitudeAt(back, r.times[k]!, q)) throw new Error(`attitude track: no key at ${r.times[k]}`);
      worst = Math.max(worst, qangle(q, r.quats.subarray(4 * k, 4 * k + 4)));
    }
  return {
    bytes,
    runs: thinned.length,
    keys: back.times.length,
    records,
    maxErrorDeg: (worst * 180) / Math.PI,
    start: runs[0]?.times[0] ?? NaN,
    stop: runs.at(-1)?.times.at(-1) ?? NaN,
  };
}
