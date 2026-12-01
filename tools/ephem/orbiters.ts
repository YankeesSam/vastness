// VN-EPH-003, VN-EPH-009, VN-EPH-011: orbiters (Juno at Jupiter, LRO and CAPSTONE at the Moon), stored relative to
// their parent. The mission span comes from Horizons' refusals (as for heliocentric spacecraft). Each year is sampled
// at BASE_STEP_MIN and split where the orbiter is captured: before it the states are not bound to the parent (the
// transfer, or Juno's cruise) and only position segments fit; after it both position and element segments are
// fitted, segments still over the tolerance are fitted again from FINE_STEP_MIN samples, and the kind with fewer
// misses, then fewer bytes, is kept. Every sample fetched is checked against the written file: that whole-mission
// size and worst error decide (OI-6) between the whole mission, when it fits the budget, and the segments within
// WINDOW_DAYS of the build date. Deterministic on a warm cache (VN-GEN-010).

import { createHash } from "node:crypto";
import { BODIES, type BodyId } from "../../src/core/constants.ts";
import { evaluateFile } from "../../src/core/ephem/ephemeris.ts";
import { fitSegment } from "../../src/core/ephem/chebyshev.ts";
import { elementSeries, fitElementSegment } from "../../src/core/ephem/elements.ts";
import {
  KIND_ELEMENTS_NS,
  KIND_POSITION,
  findSegment,
  readEphemeris,
  writeEphemeris,
  type EphemerisFile,
  type SegmentInput,
} from "../../src/core/ephem/format.ts";
import { J2000_JD, SECONDS_PER_DAY, calendarToJd } from "../../src/core/time/scales.ts";
import { TOLERANCE_KM, fitAdaptive, type FitOptions, type FitResult, type Miss, type Sample } from "./fit.ts";
import { vectorParams } from "./horizons.ts";
import type { Fetcher } from "./main.ts";
import {
  JUMP_KM,
  chunkBounds,
  generateSpacecraft,
  discoverCoverage,
  fetchGap,
  fetchSamples,
  missRuns,
  tdbText,
  type Fetched,
  type Seam,
} from "./spacecraft.ts";

/**
 * The element kind the pipeline fits (T-097): non-singular elements, which hold through near-circular orbits (LRO
 * 2009-2011) where the classic set (periapsis, M) breaks down, and fit eccentric ones (CAPSTONE) as well.
 */
export const ELEMENT_KIND: typeof KIND_ELEMENTS_NS = KIND_ELEMENTS_NS;

export interface OrbiterSpec {
  id: number;
  name: string;
  /** The parent body (599 Jupiter, 301 the Moon). */
  center: number;
  tolerance: keyof typeof TOLERANCE_KM;
  /** T-085: the mission ended by entering the parent (Galileo into Jupiter): no illustrative orbit after it. */
  ends_in_parent?: boolean;
  /**
   * T-113 (D-007): until this date (YYYY-MM-DD, 0h TDB) the cruise is fitted heliocentric like any spacecraft
   * (spacecraft.ts, its 1 min ladder for flybys far from the parent) and stored in chunks centred on the Sun; the
   * years after it relative to the parent. Cassini and Galileo, whose cruise flybys of Venus, Earth and asteroids
   * relative to the parent missed by hundreds of km.
   */
  cruise_until?: string;
  /** T-112: moons go through the same fit with a base step of their own (minutes; default BASE_STEP_MIN). */
  base_step_min?: number;
  /** Manifest kind (default "spacecraft"); moons are "moon". */
  kind?: "spacecraft" | "moon";
}

export interface OrbitersFile {
  /** The build date (UTC calendar date) the window is centred on; fixed in data so output stays deterministic. */
  build_date: string;
  window_days: number;
  budget_bytes: number;
  orbiters: OrbiterSpec[];
}

export const BASE_STEP_MIN = 5;
export const FINE_STEP_MIN = 1;
/** Sample intervals per segment before halving: 14 days at 5 min, halved down to what the orbit needs. */
export const INITIAL_INTERVALS = 4096;

/** Most separate fine refits one kind may ask for in one round of one part. */
export const MAX_RUNS = 48;
/** After capture, element misses within this span are taken as the end of the insertion burn. */
export const SETTLE_S = 2 * 86400;
/** A fine refit covers at least this span, so both sides of a seam inside it have enough points. */
export const MIN_RUN_S = 2 * 3600;
/**
 * Position segments still over the tolerance after the fine refit are sampled at this step: Horizons can swing
 * between two arcs within a few minutes (LRO 2009-06-24: 28 km in a minute), which 1 min samples cannot follow.
 */
export const SUBMINUTE_STEP_S = 5;

const MIN = 60;
const DAY = SECONDS_PER_DAY;
const round = (x: number, digits: number): number => Number(x.toFixed(digits));

export interface OrbiterOptions {
  client: Fetcher;
  orbiters: OrbitersFile;
  fromYear: number;
  toYear: number;
  /** Fit target as a fraction of the tolerance (the pipeline's FIT_TARGET_FRACTION). */
  targetFraction: number;
  baseStepMin?: number;
  fineStepMin?: number;
  initialIntervals?: number;
  maxIntervals?: number;
  log?: (line: string) => void;
}

/** Index of the first sample from which every later sample is bound to the centre (negative energy); -1 if none. */
export function captureIndex(samples: readonly Sample[], mu: number): number {
  for (let i = samples.length - 1; i >= 0; i--) {
    const p = samples[i]!;
    const energy = (p.vx * p.vx + p.vy * p.vy + p.vz * p.vz) / 2 - mu / Math.hypot(p.x, p.y, p.z);
    if (!(energy < 0)) return i === samples.length - 1 ? -1 : i + 1;
  }
  return 0;
}

/** Reference mean motion for an element file: the mean rate of the unwrapped mean anomaly over the samples. */
export function referenceMeanMotion(samples: readonly Sample[], mu: number): number {
  const cols = elementSeries(
    samples.map((p) => p.t),
    samples.map((p) => [p.x, p.y, p.z, p.vx, p.vy, p.vz]),
    mu,
    0,
  );
  const m = cols[5]!;
  return (m[m.length - 1]! - m[0]!) / (samples.at(-1)!.t - samples[0]!.t);
}

export interface Piece {
  kind: typeof KIND_POSITION | typeof ELEMENT_KIND;
  degree: number;
  segments: SegmentInput[];
  meanMotion: number;
  misses: Miss[];
  refined: { t0: number; t1: number; step_minutes: number }[];
  /** Segments already refitted from fine samples: what is over there is a miss. */
  fine: Set<SegmentInput>;
  /** Position jumps between Horizons' trajectory arcs, where a segment boundary was put. */
  seams: Seam[];
  opts: (n: number, degrees?: readonly number[]) => FitOptions;
}

const fileOf = (o: OrbiterSpec, p: Piece, mu: number, segments = p.segments): Uint8Array =>
  writeEphemeris({
    objectId: o.id,
    centerId: o.center,
    degree: p.degree,
    segments,
    ...(p.kind === ELEMENT_KIND ? { kind: ELEMENT_KIND, mu, meanMotion: p.meanMotion } : {}),
  });

const parse = (b: Uint8Array): EphemerisFile => readEphemeris(b.buffer, b.byteOffset, b.byteLength);

/**
 * Error of the file at every sample, per segment, and the overall worst with its epoch. With `hermite`, also at the
 * cubic Hermite midpoint of consecutive samples in the same segment (positions and velocities of both): a fit can pass
 * at every sample and still swing between them. Only with `hermiteJumpKm` > 0 (samples sorted), and not across a
 * pair that is itself a seam (jumping more than that).
 */
export function fileErrors(f: EphemerisFile, samples: readonly Sample[], hermiteJumpKm = 0) {
  const out = new Float64Array(6);
  const perSegment = new Float64Array(f.segmentCount);
  let km = 0;
  let epoch = f.start;
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]!;
    const s = findSegment(f, p.t);
    if (s < 0) continue;
    evaluateFile(f, p.t, out);
    const e = Math.hypot(out[0]! - p.x, out[1]! - p.y, out[2]! - p.z);
    const err = Number.isFinite(e) ? e : Infinity;
    if (err > perSegment[s]!) perSegment[s] = err;
    if (err > km) {
      km = err;
      epoch = p.t;
    }
    const q = hermiteJumpKm > 0 ? samples[i + 1] : undefined;
    if (q && q.t <= f.t1[s]! && jumpIndices([p, q], hermiteJumpKm).length === 0) {
      const h = q.t - p.t;
      evaluateFile(f, p.t + h / 2, out);
      const hx = (p.x + q.x) / 2 + (h / 8) * (p.vx - q.vx);
      const hy = (p.y + q.y) / 2 + (h / 8) * (p.vy - q.vy);
      const hz = (p.z + q.z) / 2 + (h / 8) * (p.vz - q.vz);
      const m = Math.hypot(out[0]! - hx, out[1]! - hy, out[2]! - hz);
      const me = Number.isFinite(m) ? m : Infinity;
      if (me > perSegment[s]!) perSegment[s] = me;
    }
  }
  return { km, epoch, perSegment };
}

const perSegmentMax = (e: { perSegment: Float64Array }): number => Math.max(0, ...e.perSegment);

/**
 * Indices j where the step from sample j - 1 to j disagrees with the trapezoid of their velocities by more than
 * `km`: a seam between trajectory arcs (smooth lunar or Jovian motion stays well under 1 km at 1 min).
 */
export function jumpIndices(s: readonly Sample[], km: number): number[] {
  const out: number[] = [];
  for (let i = 1; i < s.length; i++) {
    const a = s[i - 1]!;
    const b = s[i]!;
    const h = (b.t - a.t) / 2;
    const e = Math.hypot(b.x - a.x - h * (a.vx + b.vx), b.y - a.y - h * (a.vy + b.vy), b.z - a.z - h * (a.vz + b.vz));
    if (e > km) out.push(i);
  }
  return out;
}

/** One least-squares segment of the piece's kind and degree over [t0, t1] from all of `pts` (no held-out points). */
function fitOne(piece: Piece, pts: readonly Sample[], t0: number, t1: number, mu: number): SegmentInput {
  const times = pts.map((p) => p.t);
  if (piece.kind === ELEMENT_KIND) {
    const series = elementSeries(
      times,
      pts.map((p) => [p.x, p.y, p.z, p.vx, p.vy, p.vz]),
      mu,
      piece.meanMotion,
      ELEMENT_KIND,
    );
    if (pts.length < piece.degree + 1) throw new RangeError(`too few points (${pts.length}) for a segment`);
    return { t0, t1, coeffs: fitElementSegment(t0, t1, times, series, piece.degree) };
  }
  if (2 * pts.length < piece.degree + 1) throw new RangeError(`too few points (${pts.length}) for a segment`);
  return {
    t0,
    t1,
    coeffs: fitSegment(
      t0,
      t1,
      times,
      pts.map((p) => [p.x, p.y, p.z]),
      pts.map((p) => [p.vx, p.vy, p.vz]),
      piece.degree,
    ),
  };
}

/**
 * Fine samples with seams before the given indices: each side is fitted on its own points, the boundary at the first
 * sample after the seam, and halved while over `targetKm` at its points and both halves keep enough points.
 */
function fitAcrossSeams(
  piece: Piece,
  pts: readonly Sample[],
  jumps: readonly number[],
  mu: number,
  targetKm: number,
): SegmentInput[] {
  // Points a segment needs: elements have no velocity rows, so twice the coefficients for a well-posed fit (with only
  // degree + 1 the polynomial interpolates and swings between them: 1,600 km in LRO's 2026 seams).
  const need = piece.kind === ELEMENT_KIND ? 2 * (piece.degree + 1) : piece.degree + 1;
  const out: SegmentInput[] = [];
  const work = (side: readonly Sample[], a: number, b: number): void => {
    const seg = fitOne(piece, side, a, b, mu);
    const m = (a + b) / 2;
    const left = side.filter((p) => p.t <= m);
    const right = side.filter((p) => p.t >= m);
    const f = parse(
      writeEphemeris({
        objectId: 0,
        centerId: 0,
        degree: piece.degree,
        segments: [seg],
        ...(piece.kind === ELEMENT_KIND ? { kind: ELEMENT_KIND, mu, meanMotion: piece.meanMotion } : {}),
      }),
    );
    if (perSegmentMax(fileErrors(f, side, Infinity)) > targetKm && left.length >= need && right.length >= need) {
      work(left, a, m);
      work(right, m, b);
    } else out.push(seg);
  };
  // Sides between seams; one too short for the degree (a lone sample between two arcs) is dropped and the next side
  // starts where the last kept one ended.
  const cuts = [0, ...jumps, pts.length];
  const sides: Sample[][] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const side = pts.slice(cuts[k]!, cuts[k + 1]!);
    if (side.length >= need) sides.push(side);
  }
  if (sides.length === 0) throw new RangeError("no side of the seams has enough points");
  // The boundary is the first sample after the seam: a lookup at it finds the later segment, whose data it is.
  let a = pts[0]!.t;
  sides.forEach((side, k) => {
    const b = k === sides.length - 1 ? pts.at(-1)!.t : sides[k + 1]![0]!.t;
    work(side, a, b);
    a = b;
  });
  return out;
}

export async function fitKind(
  oo: OrbiterOptions,
  o: OrbiterSpec,
  kind: Piece["kind"],
  samples: Sample[],
  acc: Fetched,
): Promise<Piece | undefined> {
  const mu = BODIES[o.center as BodyId].gmKm3S2;
  const tol = TOLERANCE_KM[o.tolerance];
  const target = tol * oo.targetFraction;
  const base = oo.initialIntervals ?? INITIAL_INTERVALS;
  const meanMotion = kind === ELEMENT_KIND ? referenceMeanMotion(samples, mu) : 0;
  const elements = kind === ELEMENT_KIND ? { mu, meanMotion, kind: ELEMENT_KIND } : undefined;
  const opts = (n: number, degrees?: readonly number[]) => ({
    toleranceKm: tol,
    targetKm: target,
    joinShortTail: true,
    initialIntervals: Math.max(4, Math.min(base, n - (n % 2))),
    ...(degrees ? { degrees } : {}),
    ...(elements ? { elements } : {}),
  });
  let fit: FitResult;
  try {
    fit = fitAdaptive(samples, opts(samples.length - 1));
  } catch (e) {
    if (e instanceof RangeError) return undefined; // too short for any degree
    throw e;
  }
  const piece: Piece = {
    kind,
    degree: fit.degree,
    segments: fit.segments,
    meanMotion,
    misses: [],
    refined: [],
    fine: new Set(),
    seams: [],
    opts,
  };
  return (await refine(oo, o, piece, acc)) ? piece : undefined;
}

/**
 * Refits, from FINE_STEP_MIN samples, every segment over the tolerance at any sample fetched so far or between two
 * of them (Hermite midpoints), until none is left that has not been refitted; what is still over is a miss. False
 * when this kind cannot follow a run at all.
 */
async function refine(oo: OrbiterOptions, o: OrbiterSpec, piece: Piece, acc: Fetched): Promise<boolean> {
  const mu = BODIES[o.center as BodyId].gmKm3S2;
  const tol = TOLERANCE_KM[o.tolerance];
  const fine = fineStep(oo, o);
  const errors = () => {
    const check = [...acc.samples].sort((x, y) => x.t - y.t);
    const e = fileErrors(parse(fileOf(o, piece, mu)), check, Math.min(JUMP_KM, tol / 2));
    return piece.segments.map((s, i) => ({ seg: s, t0: s.t0, t1: s.t1, errorKm: e.perSegment[i]! }));
  };
  for (let round = 0; round < 4; round++) {
    const over = errors().filter((m) => m.errorKm > tol && !piece.fine.has(m.seg));
    if (over.length === 0) break;
    // A kind that needs the fine step all over the part (positions through every perilune of an eccentric orbit)
    // is not the smaller one: it stops here, its misses listed, rather than fetching thousands of fine windows.
    if (missRuns(over).length > MAX_RUNS) break;
    // Segment bounds fall on even base samples, so each run is a whole even number of fine steps.
    // Grown to whole neighbouring segments until at least MIN_RUN_S long, so each side of a seam has the points
    // its degree needs.
    const segs = piece.segments;
    const runs = missRuns(
      missRuns(over).map((r) => {
        let i = segs.findIndex((x) => x.t0 === r.t0);
        let j = segs.findIndex((x) => x.t1 === r.t1);
        while (segs[j]!.t1 - segs[i]!.t0 < MIN_RUN_S && (i > 0 || j < segs.length - 1)) {
          if (i > 0) i--;
          if (j < segs.length - 1) j++;
        }
        return { t0: segs[i]!.t0, t1: segs[j]!.t1, errorKm: r.errorKm };
      }),
    );
    const out = segs.filter((s) => !runs.some((r) => s.t0 >= r.t0 && s.t1 <= r.t1));
    for (const r of runs) {
      const pts = await fetchSamples(oo.client, o, r.t0, r.t1, fine, oo.maxIntervals ?? 20_000, acc);
      for (const p of pts) acc.samples.push(p);
      piece.refined.push({ t0: r.t0, t1: r.t1, step_minutes: fine });
      let sub: SegmentInput[];
      try {
        const thr = Math.min(JUMP_KM, tol / 2);
        let jumps = jumpIndices(pts, thr);
        if (jumps.length === 0) sub = fitAdaptive(pts, piece.opts(pts.length - 1, [piece.degree])).segments;
        else {
          // Each seam placed to a second: the minute around it sampled at GAP_INTERVALS, so the boundary falls
          // where Horizons switches arcs and not up to a minute away (CAPSTONE's 65 km seam on 2024-04-25).
          const dense: Sample[] = [];
          let from = 0;
          for (const j of jumps) {
            for (let k = from; k < j; k++) dense.push(pts[k]!);
            const gap = await fetchGap(oo.client, o, pts[j - 1]!.t, pts[j]!.t, acc);
            acc.samples.push(...gap);
            dense.push(...gap.slice(1, -1));
            from = j;
          }
          for (let k = from; k < pts.length; k++) dense.push(pts[k]!);
          jumps = jumpIndices(dense, thr);
          sub = fitAcrossSeams(piece, dense, jumps, mu, tol * oo.targetFraction);
          for (const j of jumps) {
            const a = dense[j - 1]!;
            const b = dense[j]!;
            if (!piece.seams.some((x) => x.t === a.t)) {
              // The jump beyond smooth motion: the step against the trapezoid of the two velocities.
              const h = (b.t - a.t) / 2;
              const jump = Math.hypot(
                b.x - a.x - h * (a.vx + b.vx),
                b.y - a.y - h * (a.vy + b.vy),
                b.z - a.z - h * (a.vz + b.vz),
              );
              piece.seams.push({ t: a.t, t_after: b.t, jump_km: jump });
            }
          }
        }
      } catch (e) {
        if (!(e instanceof RangeError)) throw e;
        return false; // e.g. elements through an unbound state
      }
      for (const x of sub) piece.fine.add(x);
      out.push(...sub);
    }
    piece.segments = out.sort((a, b) => a.t0 - b.t0);
  }
  if (piece.kind === KIND_POSITION && o.kind !== "moon") await refineSubMinute(oo, o, piece, acc, errors);
  piece.misses = missRuns(errors().filter((m) => m.errorKm > tol));
  piece.refined = mergeRefined(piece.refined);
  return true;
}

/** Refined windows merged where they touch, per step. */
function mergeRefined(refined: Piece["refined"]): Piece["refined"] {
  const steps = [...new Set(refined.map((r) => r.step_minutes))].sort((x, y) => y - x);
  return steps.flatMap((step_minutes) =>
    missRuns(
      refined.filter((r) => r.step_minutes === step_minutes).map((r) => ({ t0: r.t0, t1: r.t1, errorKm: 0 })),
    ).map((r) => ({ t0: r.t0, t1: r.t1, step_minutes })),
  );
}

/** The last rung for positions: runs the fine refit left over the tolerance, from SUBMINUTE_STEP_S samples. */
async function refineSubMinute(
  oo: OrbiterOptions,
  o: OrbiterSpec,
  piece: Piece,
  acc: Fetched,
  errors: () => (Miss & { seg: SegmentInput })[],
): Promise<void> {
  const tol = TOLERANCE_KM[o.tolerance];
  const mu = BODIES[o.center as BodyId].gmKm3S2;
  const left = missRuns(errors().filter((m) => m.errorKm > tol && piece.fine.has(m.seg)));
  if (left.length > MAX_RUNS) return;
  // Grown to segment boundaries on the minute grid (one placed at a seam is off it), which requests need.
  const segs = piece.segments;
  const runs = missRuns(
    left.map((r) => {
      let i = segs.findIndex((x) => x.t0 === r.t0);
      let j = segs.findIndex((x) => x.t1 === r.t1);
      while (i > 0 && segs[i]!.t0 % MIN !== 0) i--;
      while (j < segs.length - 1 && segs[j]!.t1 % MIN !== 0) j++;
      return { t0: segs[i]!.t0, t1: segs[j]!.t1, errorKm: r.errorKm };
    }),
  );
  const step = round(SUBMINUTE_STEP_S / MIN, 4);
  for (const r of runs) {
    const n = (r.t1 - r.t0) / SUBMINUTE_STEP_S;
    // Not at an edge off the grid, and of a length one request holds.
    if (r.t0 % MIN !== 0 || r.t1 % MIN !== 0 || n > (oo.maxIntervals ?? 20_000)) continue;
    const pts = await fetchGap(oo.client, o, r.t0, r.t1, acc, n);
    for (const p of pts) acc.samples.push(p);
    let sub: SegmentInput[];
    try {
      sub = fitAdaptive(pts, piece.opts(n, [piece.degree])).segments;
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      continue;
    }
    // Kept where it is closer to everything sampled there (a real seam is better served by the cut at it).
    const inside = (s: SegmentInput): boolean => s.t0 >= r.t0 && s.t1 <= r.t1;
    const check = acc.samples.filter((p) => p.t >= r.t0 && p.t <= r.t1).sort((x, y) => x.t - y.t);
    const worst = (segments: SegmentInput[]): number =>
      perSegmentMax(fileErrors(parse(fileOf(o, piece, mu, segments)), check, Math.min(JUMP_KM, tol / 2)));
    if (!(worst(sub) < worst(piece.segments.filter(inside)))) continue;
    for (const x of sub) piece.fine.add(x);
    piece.segments = piece.segments
      .filter((x) => !inside(x))
      .concat(sub)
      .sort((x, y) => x.t0 - y.t0);
    piece.refined.push({ t0: r.t0, t1: r.t1, step_minutes: step });
  }
}

/** A part's candidate: one kind for the whole part, or elements with position files where elements miss (T-097). */
export interface Candidate {
  label: "position" | "elements" | "mixed";
  /** Consecutive files, contiguous: each shares its last segment end with the next one's first segment start. */
  files: Piece[];
  misses: Miss[];
  refined: Piece["refined"];
  seams: Seam[];
}

const single = (p: Piece): Candidate => ({
  label: p.kind === ELEMENT_KIND ? "elements" : "position",
  files: [p],
  misses: p.misses,
  refined: p.refined,
  seams: p.seams,
});

/**
 * T-097: the element piece with position files in place of its element segments over the tolerance (at the samples
 * or between them), where the positions do better there. Each window grows outwards to element segment boundaries
 * that are position segment boundaries too, so no segment is fitted again (a refit on the few samples left beside a
 * seam swung by 1.5 million km on LRO's 2026 seams). Undefined when no window is taken.
 */
export function mixKinds(o: OrbiterSpec, el: Piece, pos: Piece, samples: readonly Sample[]): Candidate | undefined {
  const mu = BODIES[o.center as BodyId].gmKm3S2;
  const tol = TOLERANCE_KM[o.tolerance];
  const thr = Math.min(JUMP_KM, tol / 2);
  const check = [...samples].sort((x, y) => x.t - y.t);
  const elErr = fileErrors(parse(fileOf(o, el, mu)), check, thr).perSegment;
  const es = el.segments;
  const ps = pos.segments;
  const at = (t0: number, t1: number) => check.filter((p) => p.t >= t0 && p.t <= t1);
  // Element segments over the tolerance, as runs of consecutive indices [i, j].
  const runs: [number, number][] = [];
  es.forEach((_, i) => {
    if (!(elErr[i]! > tol)) return;
    const last = runs.at(-1);
    if (last && last[1] === i - 1) last[1] = i;
    else runs.push([i, i]);
  });
  // Position segments over [a, b], when both edges are position segment boundaries too.
  const starts = new Map(ps.map((x, k) => [x.t0, k]));
  const ends = new Map(ps.map((x, k) => [x.t1, k]));
  const clip = (a: number, b: number): SegmentInput[] | undefined => {
    const k0 = starts.get(a);
    const k1 = ends.get(b);
    return k0 === undefined || k1 === undefined || k1 < k0 ? undefined : ps.slice(k0, k1 + 1);
  };
  const windows: { i: number; j: number; segs: SegmentInput[] }[] = [];
  for (const [i0, j0] of runs) {
    // Each edge moved out, one element segment at a time, to where a position segment boundary meets it.
    let i = i0;
    let j = j0;
    while (i > 0 && !starts.has(es[i]!.t0)) i--;
    while (j < es.length - 1 && !ends.has(es[j]!.t1)) j++;
    const segs = clip(es[i]!.t0, es[j]!.t1);
    if (!segs) continue;
    const prev = windows.at(-1);
    if (prev && i <= prev.j + 1) {
      // Grown into the window before: one window over both.
      windows[windows.length - 1] = { i: prev.i, j, segs: clip(es[prev.i]!.t0, es[j]!.t1)! };
      continue;
    }
    windows.push({ i, j, segs });
  }
  // Kept where the positions' worst error in the window is under the elements' there.
  const kept = windows.filter((w) => {
    const pts = at(es[w.i]!.t0, es[w.j]!.t1);
    const p = perSegmentMax(fileErrors(parse(fileOf(o, pos, mu, w.segs)), pts, thr));
    const e = Math.max(...Array.from(elErr.subarray(w.i, w.j + 1)));
    return p < e;
  });
  // Positions over the whole part are the position candidate already.
  if (kept.length === 0 || (kept.length === 1 && kept[0]!.i === 0 && kept[0]!.j === es.length - 1)) return undefined;
  const files: Piece[] = [];
  const sub = (p: Piece, segments: SegmentInput[]): Piece => ({ ...p, segments, misses: [], refined: [], seams: [] });
  let next = 0;
  for (const w of kept) {
    if (w.i > next) files.push(sub(el, es.slice(next, w.i)));
    files.push(sub(pos, w.segs));
    next = w.j + 1;
  }
  if (next < es.length) files.push(sub(el, es.slice(next)));
  const misses = fileMisses(o, files, check);
  const seams = [...el.seams, ...pos.seams.filter((x) => !el.seams.some((y) => y.t === x.t))].sort((x, y) => x.t - y.t);
  const refined = mergeRefined([...el.refined, ...pos.refined]);
  return { label: "mixed", files, misses: missRuns(misses), refined, seams };
}

/** Each file's own misses (its segments over the tolerance), set on it; all of them, merged. */
function fileMisses(o: OrbiterSpec, files: readonly Piece[], samples: readonly Sample[]): Miss[] {
  const mu = BODIES[o.center as BodyId].gmKm3S2;
  const tol = TOLERANCE_KM[o.tolerance];
  const check = [...samples].sort((x, y) => x.t - y.t);
  for (const f of files) {
    const pts = check.filter((p) => p.t >= f.segments[0]!.t0 && p.t <= f.segments.at(-1)!.t1);
    const e = fileErrors(parse(fileOf(o, f, mu)), pts, Math.min(JUMP_KM, tol / 2)).perSegment;
    f.misses = missRuns(
      f.segments.map((s, k) => ({ t0: s.t0, t1: s.t1, errorKm: e[k]! })).filter((m) => m.errorKm > tol),
    );
  }
  return missRuns(files.flatMap((f) => f.misses));
}

/**
 * The mix's position files refined where they still miss: over a whole part positions may miss too often to be
 * refined at all (MAX_RUNS; LRO's 2011), over the few windows a mix takes from them they are.
 */
async function refineMix(oo: OrbiterOptions, o: OrbiterSpec, mix: Candidate, acc: Fetched): Promise<Candidate> {
  for (const f of mix.files) {
    if (f.kind === KIND_POSITION && f.misses.length > 0) await refine(oo, o, f, acc);
  }
  return {
    ...mix,
    misses: fileMisses(o, mix.files, acc.samples),
    refined: mergeRefined([...mix.refined, ...mix.files.flatMap((f) => f.refined)]),
    seams: [...mix.seams, ...mix.files.flatMap((f) => f.seams)]
      .filter((x, i, all) => all.findIndex((y) => y.t === x.t) === i)
      .sort((x, y) => x.t - y.t),
  };
}

/** The parts of a heliocentric spacecraft object (spacecraft.ts) an orbiter's cruise takes over. */
interface CruiseObject {
  coverage: { start: number; end: number };
  chunks: Record<string, unknown>[];
  max_error_km: { km: number; epoch: number; jd_tdb: string };
  misses: { t0: number; t1: number; error_km: number }[];
  refined: { t0: number; t1: number; step_minutes: number }[];
  seams: { t: number; t_after: number; jump_km: number }[];
  query: Record<string, string>;
}

/**
 * The refit step: FINE_STEP_MIN, except for a moon, whose segments at its base step can span hundreds of days
 * (Callisto at 4 h): the largest divisor of its base step no more than a tenth of it (Callisto 24 min, Io 3 min).
 */
export function fineStep(oo: Pick<OrbiterOptions, "fineStepMin" | "baseStepMin">, o: OrbiterSpec): number {
  if (oo.fineStepMin !== undefined) return oo.fineStepMin;
  if (o.kind !== "moon") return FINE_STEP_MIN;
  const base = o.base_step_min ?? oo.baseStepMin ?? BASE_STEP_MIN;
  for (let d = Math.floor(base / 10); d > 1; d--) if (base % d === 0) return d;
  return FINE_STEP_MIN;
}

/** TDB seconds since J2000 at 0h TDB of an ISO date. */
const dateTdb = (iso: string): number => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return (calendarToJd(y, m, d, 0) - J2000_JD) * DAY;
};

/** TDB seconds since J2000 at 0h UTC of an ISO date, near enough (TDB - UTC is about a minute) to centre a window. */
const dateSeconds = (iso: string): number => {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return (calendarToJd(y, m, d, 0) - J2000_JD) * DAY;
};

export interface OrbiterChunk {
  file: string;
  bytes: Uint8Array;
  kind: Piece["kind"];
  degree: number;
  segments: SegmentInput[];
  meanMotion: number;
}

/** Generates every orbiter's chunk files and manifest object. */
export async function generateOrbiters(
  oo: OrbiterOptions,
): Promise<{ files: Map<string, Uint8Array>; objects: unknown[] }> {
  const files = new Map<string, Uint8Array>();
  const objects: unknown[] = [];
  const cfg = oo.orbiters;
  for (const o of [...cfg.orbiters].sort((a, b) => a.id - b.id)) {
    const mu = BODIES[o.center as BodyId].gmKm3S2;
    const tol = TOLERANCE_KM[o.tolerance];
    const stepMin = o.base_step_min ?? oo.baseStepMin ?? BASE_STEP_MIN;
    const found = await discoverCoverage(oo.client, o.id, oo.fromYear, oo.toYear, o.center);
    // T-113: the heliocentric cruise first, then the parent years from where it ends.
    let cruise: { files: Map<string, Uint8Array>; object: CruiseObject } | undefined;
    let cov = found;
    if (o.cruise_until) {
      // The heliocentric pipeline holds the cruise tolerance (50 km) only.
      if (o.tolerance !== "cruise") throw new RangeError(`${o.name}: cruise_until needs the cruise tolerance`);
      const until = dateTdb(o.cruise_until);
      if (!(until > found.start && until < found.end)) {
        throw new RangeError(`${o.name}: cruise_until ${o.cruise_until} is outside the coverage`);
      }
      const r = await generateSpacecraft({
        client: oo.client,
        spacecraft: [{ id: o.id, name: o.name, until }],
        fromYear: oo.fromYear,
        toYear: oo.toYear,
        chunkYears: 10,
        targetFraction: oo.targetFraction,
        ...(oo.maxIntervals ? { maxIntervals: oo.maxIntervals } : {}),
        ...(oo.log ? { log: oo.log } : {}),
      });
      cruise = { files: r.files, object: r.objects[0] as CruiseObject };
      cov = { ...found, start: until };
    }
    const acc: Fetched = { samples: [], seams: [], retrieved: [], sources: new Set(), requests: 0 };
    const pieces: (Piece & { t0: number; t1: number })[] = [];
    const parts: { t0: number; t1: number; best: Candidate; candidates: unknown[] }[] = [];
    let allSamples: Sample[] = [];
    // A moon at a step of an hour or more is fetched a decade per request (a year would be a request of its own).
    const decades = new Map<number, Sample[]>();
    const yearSamples = async (a: number, b: number): Promise<Sample[]> => {
      const max = oo.maxIntervals ?? 20_000;
      if (o.kind !== "moon" || stepMin < 60) return fetchSamples(oo.client, o, a, b, stepMin, max, acc);
      const [d0, d1] = chunkBounds(cov.start, cov.end, 10, oo.fromYear).find(([x, y]) => a >= x && a < y)!;
      // Only where the year's edges fall on the decade's sample grid, so each year starts and ends on a sample.
      const g = stepMin * MIN;
      if ((a - d0) % g !== 0 || (b - d0) % g !== 0) return fetchSamples(oo.client, o, a, b, stepMin, max, acc);
      let d = decades.get(d0);
      if (!d) {
        d = await fetchSamples(oo.client, o, d0, d1, stepMin, max, acc);
        decades.set(d0, d);
      }
      return d.filter((p) => p.t >= a && p.t <= b);
    };
    // One year fitted: its files and manifest parts, committed by the caller.
    const fitYear = async (a: number, b: number) => {
      const pieces: (Piece & { t0: number; t1: number })[] = [];
      const parts: { t0: number; t1: number; best: Candidate; candidates: unknown[] }[] = [];
      acc.samples.length = 0;
      const samples = await yearSamples(a, b);
      for (const p of samples) acc.samples.push(p);
      const k = captureIndex(samples, mu);
      // Split at the first even sample from which the orbiter stays bound; the parts need a few samples each.
      let split = k <= 0 ? k : k + (k % 2);
      if (split >= samples.length - 16) split = -1;
      if (split >= 0 && split <= 16) split = 0;
      const fitPart = async (part: Sample[], bound: boolean) => {
        const candidates: Piece[] = [];
        const pos = await fitKind(oo, o, KIND_POSITION, part, acc);
        if (pos) candidates.push(pos);
        if (bound) {
          const el = await fitKind(oo, o, ELEMENT_KIND, part, acc).catch((e: unknown) => {
            if (e instanceof RangeError && /elliptic/.test(e.message)) return undefined;
            throw e;
          });
          if (el) candidates.push(el);
        }
        // Each kind against the fine samples the other fetched too.
        for (const c of candidates) await refine(oo, o, c, acc);
        const all = candidates.map(single);
        const el = candidates.find((c) => c.kind === ELEMENT_KIND);
        if (pos && el) {
          const mixed = mixKinds(o, el, pos, acc.samples);
          if (mixed) all.push(await refineMix(oo, o, mixed, acc));
        }
        const sized = all.map((c) => {
          let km = 0;
          let bytes = 0;
          for (const f of c.files) {
            const b = fileOf(o, f, mu);
            bytes += b.byteLength;
            km = Math.max(km, fileErrors(parse(b), acc.samples).km);
          }
          return { c, bytes, err: { km } };
        });
        if (sized.length === 0) {
          throw new RangeError(`${o.name}: no fit for ${tdbText(part[0]!.t)}..${tdbText(part.at(-1)!.t)}`);
        }
        // The smaller of those within tolerance everywhere; when none is, the one with the smaller worst error.
        const missing = (z: (typeof sized)[number]): number => (z.c.misses.length > 0 ? 1 : 0);
        sized.sort((x, y) => missing(x) - missing(y) || (missing(x) ? x.err.km - y.err.km : 0) || x.bytes - y.bytes);
        return { part, sized };
      };
      let fitted =
        split < 0
          ? [await fitPart(samples, false)]
          : split === 0
            ? [await fitPart(samples, true)]
            : [await fitPart(samples.slice(0, split + 1), false), await fitPart(samples.slice(split), true)];
      // Elements cannot follow the end of an insertion burn: when they lose (to positions or a mix) to misses within SETTLE_S of capture,
      // the transfer is taken to end after the last of those and both parts are fitted again.
      for (let tries = 0; tries < 3 && fitted.length === 2; tries++) {
        const bound = fitted[1]!.sized;
        const el = bound.find((z) => z.c.label === "elements");
        if (!el || bound[0]!.c.label === "elements") break;
        const early = el.c.misses.filter((x) => x.t0 < samples[split]!.t + SETTLE_S);
        if (early.length === 0) break;
        const m = Math.max(...early.map((x) => x.t1));
        let idx = samples.findIndex((p) => p.t >= m);
        idx += idx % 2;
        if (idx <= split || idx >= samples.length - 16) break;
        split = idx;
        fitted = [await fitPart(samples.slice(0, split + 1), false), await fitPart(samples.slice(split), true)];
      }
      for (const { part: s, sized } of fitted) {
        const best = sized[0]!.c;
        for (const f of best.files) pieces.push({ ...f, t0: f.segments[0]!.t0, t1: f.segments.at(-1)!.t1 });
        parts.push({
          t0: s[0]!.t,
          t1: s.at(-1)!.t,
          best,
          candidates: sized.map((z) => ({
            kind: z.c.label,
            bytes: z.bytes,
            degree: z.c.label === "mixed" ? undefined : z.c.files[0]!.degree,
            files: z.c.files.length,
            segments: z.c.files.reduce((n, f) => n + f.segments.length, 0),
            max_error_km: round(z.err.km, 4),
            misses: z.c.misses.length,
          })),
        });
        oo.log?.(
          `${o.name} ${tdbText(s[0]!.t)}: ` +
            sized
              .map(
                (z) =>
                  `${z.c.label} ${z.bytes} B${z.c.files.length > 1 ? ` in ${z.c.files.length} files` : ""}, ` +
                  `max ${z.err.km.toFixed(3)} km, ${z.c.misses.length} misses`,
              )
              .join("; ") +
            ` -> ${best.label}`,
        );
      }
      const bytes = pieces.reduce((n, p) => n + fileOf(o, p, mu).byteLength, 0);
      return { pieces, parts, bytes, samples: acc.samples.filter((p) => p.t >= a && p.t <= b) };
    };
    const commit = (y: Awaited<ReturnType<typeof fitYear>>): void => {
      pieces.push(...y.pieces);
      parts.push(...y.parts);
      allSamples = allSamples.concat(y.samples);
    };
    const years = chunkBounds(cov.start, cov.end, 1, oo.fromYear);
    let span: { budget: number; bytes: number } | undefined;
    if (o.kind === "moon") {
      // T-112: a moon's span grows a year at a time from the build year, later then earlier, while the stored
      // bytes stay within the budget; each side stops at the first year that would overrun it (or at the coverage).
      const build = dateSeconds(cfg.build_date);
      const k0 = Math.max(
        0,
        years.findIndex(([, b]) => b > build),
      );
      const first = await fitYear(...years[k0]!);
      if (first.bytes > cfg.budget_bytes) {
        throw new RangeError(`${o.name}: one year (${first.bytes} B) is over the budget of ${cfg.budget_bytes} B`);
      }
      commit(first);
      let bytes = first.bytes;
      let [lo, hi] = [k0 - 1, k0 + 1];
      let open = { early: lo >= 0, late: hi < years.length };
      while (open.early || open.late) {
        const late = open.late && (!open.early || hi - k0 <= k0 - lo);
        const k = late ? hi : lo;
        const y = await fitYear(...years[k]!);
        if (bytes + y.bytes > cfg.budget_bytes) {
          open = late ? { ...open, late: false } : { ...open, early: false };
          continue;
        }
        commit(y);
        bytes += y.bytes;
        if (late) hi++;
        else lo--;
        open = { early: open.early && lo >= 0, late: open.late && hi < years.length };
      }
      pieces.sort((x, y) => x.t0 - y.t0);
      parts.sort((x, y) => x.t0 - y.t0);
      span = { budget: cfg.budget_bytes, bytes };
    } else for (const [a, b] of years) commit(await fitYear(a, b));
    allSamples.sort((x, y) => x.t - y.t);
    // Whole mission, measured: bytes and worst error at every sample fetched.
    const cruiseBytes = cruise ? [...cruise.files.values()].reduce((n, b) => n + b.byteLength, 0) : 0;
    const missionBytes = pieces.reduce((n, p) => n + fileOf(o, p, mu).byteLength, cruiseBytes);
    let missionWorst = cruise
      ? { km: cruise.object.max_error_km.km, epoch: cruise.object.max_error_km.epoch }
      : { km: 0, epoch: cov.start };
    for (const p of pieces) {
      const e = fileErrors(parse(fileOf(o, p, mu)), allSamples);
      if (e.km > missionWorst.km) missionWorst = { km: e.km, epoch: e.epoch };
    }
    // A moon's span was chosen within the budget: all of it is stored.
    const whole = span !== undefined || missionBytes <= cfg.budget_bytes;
    // The window: segments overlapping build date +- window_days (clamped into the mission when it lies outside).
    let w0 = dateSeconds(cfg.build_date) - cfg.window_days * DAY;
    let w1 = dateSeconds(cfg.build_date) + cfg.window_days * DAY;
    if (w0 > cov.end) [w0, w1] = [cov.end - 2 * cfg.window_days * DAY, cov.end];
    if (w1 < cov.start) [w0, w1] = [cov.start, cov.start + 2 * cfg.window_days * DAY];
    const chunks: unknown[] = [];
    const stored: OrbiterChunk[] = [];
    // The cruise is kept with the whole mission only; a window around the build date lies in the parent years.
    const keepCruise = cruise !== undefined && whole;
    if (keepCruise) {
      for (const [k, v] of cruise!.files) files.set(k, v);
      for (const c of cruise!.object.chunks) chunks.push({ ...c, center: 10, segment_kind: "position" });
    }
    for (const p of pieces) {
      const segs = whole ? p.segments : p.segments.filter((s) => s.t1 > w0 && s.t0 < w1);
      if (segs.length === 0) continue;
      const bytes = fileOf(o, p, mu, segs);
      // Named by start (TDB, to the minute): a transfer and the orbit after capture can start on the same day.
      const start = tdbText(Math.round(segs[0]!.t0 / MIN) * MIN);
      const file = `${o.id}/${start.slice(0, 10)}T${start.slice(11, 13)}${start.slice(14, 16)}.bin`;
      if (files.has(file)) throw new RangeError(`${o.name}: two chunks start at ${start}`);
      files.set(file, bytes);
      stored.push({ file, bytes, kind: p.kind, degree: p.degree, segments: segs, meanMotion: p.meanMotion });
      const e = fileErrors(parse(bytes), allSamples);
      chunks.push({
        file,
        coverage: {
          start: segs[0]!.t0,
          end: segs.at(-1)!.t1,
          start_tdb: tdbText(Math.round(segs[0]!.t0 / MIN) * MIN),
          end_tdb: tdbText(Math.round(segs.at(-1)!.t1 / MIN) * MIN),
        },
        bytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        segment_kind: p.kind === ELEMENT_KIND ? "elements" : "position",
        degree: p.degree,
        segments: segs.length,
        max_error_km: round(e.km, 4),
        target: o.id,
      });
    }
    const storedWorst = stored.reduce(
      (w, c) => {
        const e = fileErrors(parse(c.bytes), allSamples);
        return e.km > w.km ? { km: e.km, epoch: e.epoch } : w;
      },
      keepCruise
        ? { km: cruise!.object.max_error_km.km, epoch: cruise!.object.max_error_km.epoch }
        : { km: 0, epoch: cov.start },
    );
    const first = keepCruise ? cruise!.object.coverage.start : stored[0]!.segments[0]!.t0;
    const last = stored.at(-1)!.segments.at(-1)!.t1;
    const template = Object.fromEntries(
      Object.entries(
        vectorParams({ command: String(o.id), center: `500@${o.center}`, start: "", stop: "", step: "" }),
      ).filter(([k]) => k !== "START_TIME" && k !== "STOP_TIME" && k !== "STEP_SIZE"),
    );
    const missed = parts.flatMap((p) => p.best.misses).filter((m) => whole || (m.t1 > first && m.t0 < last));
    oo.log?.(
      `${o.name}: mission ${missionBytes} B, max ${missionWorst.km.toFixed(3)} km; ` +
        `${whole ? "whole mission" : `window ${tdbText(Math.round(first / MIN) * MIN)}..${tdbText(Math.round(last / MIN) * MIN)}`}; ` +
        `${acc.requests} requests`,
    );
    objects.push({
      id: o.id,
      name: o.name,
      kind: o.kind ?? "spacecraft",
      center: o.center,
      query: { ...template, STEP_SIZE: `'${stepMin} m' | '${fineStep(oo, o)} m'` },
      retrieved: [...acc.retrieved].sort().at(-1),
      source: [...acc.sources].sort().join("; "),
      horizons_coverage: {
        first: cov.first === null ? null : round(cov.first, 4),
        last: cov.last === null ? null : round(cov.last, 4),
      },
      mission: {
        coverage: {
          start: found.start,
          end: cov.end,
          start_tdb: tdbText(found.start),
          end_tdb: tdbText(cov.end),
        },
        bytes: missionBytes,
        budget_bytes: cfg.budget_bytes,
        max_error_km: {
          km: round(missionWorst.km, 4),
          epoch: missionWorst.epoch,
          jd_tdb: (J2000_JD + missionWorst.epoch / DAY).toFixed(6),
        },
        // A moon's chunks say the same per year (its parts would triple the manifest the app loads first).
        ...(o.kind === "moon"
          ? {}
          : {
              parts: parts.map((p) => ({
                start_tdb: tdbText(Math.round(p.t0 / MIN) * MIN),
                end_tdb: tdbText(Math.round(p.t1 / MIN) * MIN),
                kept: p.best.label,
                candidates: p.candidates,
              })),
            }),
      },
      ...(cruise
        ? {
            cruise: {
              center: 10,
              until_tdb: tdbText(cov.start),
              bytes: cruiseBytes,
              max_error_km: cruise.object.max_error_km,
              query: cruise.object.query,
              stored: keepCruise,
            },
          }
        : {}),
      stored: span ? "span" : whole ? "mission" : "window",
      ...(o.ends_in_parent ? { ends_in_parent: true } : {}),
      ...(whole ? {} : { window: { build_date: cfg.build_date, days: cfg.window_days } }),
      coverage: {
        start: first,
        end: last,
        start_tdb: tdbText(Math.round(first / MIN) * MIN),
        end_tdb: tdbText(Math.round(last / MIN) * MIN),
      },
      chunks,
      tolerance_km: tol,
      max_error_km: {
        km: round(storedWorst.km, 4),
        epoch: storedWorst.epoch,
        jd_tdb: (J2000_JD + storedWorst.epoch / DAY).toFixed(6),
      },
      misses: [
        ...(keepCruise ? cruise!.object.misses : []),
        ...missed.map((m) => ({ t0: m.t0, t1: m.t1, error_km: round(m.errorKm, 4) })),
      ],
      refined: [
        ...(keepCruise ? cruise!.object.refined : []),
        ...parts.flatMap((p) => p.best.refined).filter((r) => whole || (r.t1 > first && r.t0 < last)),
      ].sort((x, y) => x.t0 - y.t0 || x.step_minutes - y.step_minutes),
      seams: [
        ...(keepCruise ? cruise!.object.seams : []),
        ...parts
          .flatMap((p) => p.best.seams)
          .filter((x) => whole || (x.t > first && x.t < last))
          .map((x) => ({ t: round(x.t, 3), t_after: round(x.t_after, 3), jump_km: round(x.jump_km, 3) })),
      ].sort((x, y) => x.t - y.t),
      fallbacks: [],
    });
  }
  return { files, objects };
}
