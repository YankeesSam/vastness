import { evaluateElementSegment } from "./elements.ts";
import { evaluateSegment } from "./chebyshev.ts";
import { findSegment, isElementKind, readEphemeris, type EphemerisFile } from "./format.ts";
import { edgeFor, illustrativeState, type Illustrative, type IllustrativeEdge } from "./illustrative.ts";

// VN-EPH-005, VN-EPH-009, VN-EPH-010: the runtime ephemeris. It reads the manifest's chunk index, loads chunk files
// through an injected loader (the app passes its own-origin asset loader; tests pass files from disk), evaluates
// Chebyshev segments into caller-supplied arrays without allocating, and composes parent-relative objects (the Moon
// relative to Earth) into heliocentric states. Missing chunks are requested lazily and reported as "loading".

export interface ManifestChunk {
  file: string;
  coverage: { start: number; end: number };
  bytes?: number;
  /**
   * T-113: the centre this chunk's states are relative to, when not the object's own (Cassini's cruise is stored
   * heliocentric, its Saturn years relative to Saturn). The object's `center` stays the one the app frames it by.
   */
  center?: number;
}

export interface ManifestObject {
  id: number;
  name: string;
  origin?: boolean;
  center?: number;
  chunks?: ManifestChunk[];
  /** Orbiters: the osculating elements at the stored span's edges, for the illustrative orbit (VN-EPH-011). */
  illustrative?: Illustrative;
}

export interface EphemerisManifest {
  objects: ManifestObject[];
}

/** Loads one chunk file by its manifest path (relative to the ephemeris directory). */
export type ChunkLoader = (file: string) => Promise<ArrayBuffer | Uint8Array>;

/** "ok" wrote a state; "loading" the chunk is on its way (requested now if it was not); "outside" no coverage. */
export type EvalStatus = "ok" | "loading" | "outside" | "error";

const EMPTY = 0;
const PENDING = 1;
const LOADED = 2;
const FAILED = 3;

interface ChunkSlot {
  file: string;
  start: number;
  end: number;
  bytes: number;
  state: number;
  /** Index of the body this chunk is relative to (the object's parent unless the chunk names a centre). */
  parent: number;
  center: number | undefined;
  data: EphemerisFile | null;
  promise: Promise<void> | null;
  error: unknown;
}

interface Body {
  id: number;
  name: string;
  origin: boolean;
  /** Index of the parent body in `bodies`, -1 for the origin. */
  parent: number;
  chunks: ChunkSlot[];
  /** Chunk starts, then the last chunk's end: the chunk search table. */
  starts: Float64Array;
  /** Scratch for composing this body's parent state, and for relativeState through a chunk centre. */
  scratch: Float64Array;
  rel: Float64Array;
  illustrative: Illustrative | undefined;
}

export interface Ephemeris {
  /** Horizons IDs in the manifest, ascending. */
  readonly ids: readonly number[];
  has(id: number): boolean;
  name(id: number): string;
  /** Horizons ID of the centre the stored states are relative to, or null for the origin. */
  center(id: number): number | null;
  /** Union of the chunk coverage, TDB seconds since J2000; null for the origin. */
  coverage(id: number): { start: number; end: number } | null;
  /** Chunks of `ids` (default all) whose coverage contains t, with their parents' chunks. */
  chunksAt(t: number, ids?: readonly number[]): ManifestChunk[];
  /** Loads every chunk `chunksAt(t, ids)` names; resolves when they are all in memory. */
  load(t: number, ids?: readonly number[]): Promise<void>;
  /** State relative to the stored centre: x, y, z km, vx, vy, vz km/s into out[offset..offset+5]. */
  relativeState(id: number, t: number, out: Float64Array, offset?: number): EvalStatus;
  /** Heliocentric (frame origin) state, composed through the parent chain (VN-EPH-009). */
  state(id: number, t: number, out: Float64Array, offset?: number): EvalStatus;
  /** As state, from chunks already in memory only: "loading" where one is missing, and nothing is requested. */
  peek(id: number, t: number, out: Float64Array, offset?: number): EvalStatus;
  /** VN-EPH-011: the illustrative orbit's edge that applies at t (outside the stored span), or undefined. */
  illustrativeEdge(id: number, t: number): IllustrativeEdge | undefined;
  /**
   * VN-EPH-011: heliocentric state on the illustrative orbit at t, never an exact position: "outside" where none
   * applies (inside the stored span, or no edge on that side), else the parent's status. Separate from `state` so
   * a caller always knows which it drew.
   */
  illustrative(id: number, t: number, out: Float64Array, offset?: number): EvalStatus;
}

function findChunk(chunks: readonly ChunkSlot[], t: number): number {
  // Chunks are ascending and contiguous; a time on a boundary belongs to the later chunk.
  let lo = 0;
  let hi = chunks.length - 1;
  if (hi < 0 || !(t >= chunks[0]!.start) || !(t <= chunks[hi]!.end)) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (chunks[mid]!.start <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

const fileClock = new Float64Array(1);

/**
 * State relative to the file's centre at TDB time t from one file of either segment kind, into out[o..o+5].
 * False outside the file's coverage. For tools and checks; the runtime uses createEphemeris.
 */
export function evaluateFile(f: EphemerisFile, t: number, out: Float64Array, o = 0): boolean {
  const s = findSegment(f, t);
  if (s < 0) return false;
  if (isElementKind(f.kind)) {
    fileClock[0] = t;
    evaluateElementSegment(f, s, fileClock, out, o);
  } else {
    const n = f.degree + 1;
    evaluateSegment(f.coeffs, s * 3 * n, n, f.t0[s]!, f.t1[s]!, t, out, o);
  }
  return true;
}

export function createEphemeris(manifest: EphemerisManifest, loader: ChunkLoader): Ephemeris {
  const sorted = [...manifest.objects].sort((a, b) => a.id - b.id);
  const index = new Map<number, number>();
  sorted.forEach((o, i) => {
    if (index.has(o.id)) throw new RangeError(`manifest lists object ${o.id} twice`);
    index.set(o.id, i);
  });
  const bodies: Body[] = sorted.map((o) => {
    const chunks: ChunkSlot[] = (o.chunks ?? [])
      .map((c) => ({
        file: c.file,
        start: c.coverage.start,
        end: c.coverage.end,
        bytes: c.bytes ?? 0,
        state: EMPTY,
        parent: -1,
        center: c.center,
        data: null,
        promise: null,
        error: null,
      }))
      .sort((a, b) => a.start - b.start);
    for (let i = 1; i < chunks.length; i++) {
      if (chunks[i]!.start !== chunks[i - 1]!.end) {
        throw new RangeError(`object ${o.id}: chunks ${chunks[i - 1]!.file} and ${chunks[i]!.file} are not contiguous`);
      }
    }
    const starts = new Float64Array(chunks.length + (chunks.length > 0 ? 1 : 0));
    chunks.forEach((c, i) => (starts[i] = c.start));
    if (chunks.length > 0) starts[chunks.length] = chunks[chunks.length - 1]!.end;
    return {
      id: o.id,
      name: o.name,
      origin: o.origin === true,
      parent: -1,
      chunks,
      starts,
      scratch: new Float64Array(6),
      rel: new Float64Array(6),
      illustrative: o.illustrative,
    };
  });
  sorted.forEach((o, i) => {
    const b = bodies[i]!;
    if (b.origin) return;
    if (o.center === undefined) throw new RangeError(`object ${o.id} has no centre`);
    const p = index.get(o.center);
    if (p === undefined) throw new RangeError(`object ${o.id}: centre ${o.center} is not in the manifest`);
    b.parent = p;
    for (const c of b.chunks) {
      if (c.center === undefined) c.parent = p;
      else {
        const q = index.get(c.center);
        if (q === undefined)
          throw new RangeError(`object ${o.id}: chunk ${c.file} centre ${c.center} is not in the manifest`);
        c.parent = q;
      }
    }
  });
  // Reject cycles: every chain, through any chunk's centre, must reach the origin.
  const reaches = new Map<number, boolean>();
  const visit = (i: number, path: Set<number>): void => {
    if (reaches.get(i)) return;
    if (path.has(i)) throw new RangeError(`object ${bodies[i]!.id}: centre chain does not reach the origin`);
    const b = bodies[i]!;
    if (!b.origin && b.parent < 0) throw new RangeError(`object ${b.id} has no centre`);
    path.add(i);
    for (const p of new Set([b.parent, ...b.chunks.map((c) => c.parent)])) if (p >= 0) visit(p, path);
    path.delete(i);
    reaches.set(i, true);
  };
  bodies.forEach((_, i) => visit(i, new Set()));
  const ids = bodies.map((b) => b.id);

  function body(id: number): Body {
    const i = index.get(id);
    if (i === undefined) throw new RangeError(`unknown object ${id}`);
    return bodies[i]!;
  }

  function request(objectId: number, slot: ChunkSlot): Promise<void> {
    if (slot.promise) return slot.promise;
    slot.state = PENDING;
    slot.promise = loader(slot.file)
      .then((buf) => {
        const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
        const f = readEphemeris(u8.buffer, u8.byteOffset, u8.byteLength);
        if (f.objectId !== objectId) throw new RangeError(`${slot.file} holds object ${f.objectId}, not ${objectId}`);
        if (f.start !== slot.start || f.end !== slot.end) {
          throw new RangeError(`${slot.file} coverage does not match the manifest`);
        }
        slot.data = f;
        slot.state = LOADED;
      })
      .catch((e: unknown) => {
        slot.state = FAILED;
        slot.error = e;
        slot.promise = null;
        throw e;
      });
    return slot.promise;
  }

  /** Chunks needed for b at t, itself and its parents, into acc. */
  function collect(b: Body, t: number, acc: Set<ChunkSlot>, owners: Map<ChunkSlot, number>): void {
    for (let x: Body | undefined = b; x && !x.origin;) {
      const c = findChunk(x.chunks, t);
      const p: number = c >= 0 ? x.chunks[c]!.parent : x.parent;
      if (c >= 0) {
        acc.add(x.chunks[c]!);
        owners.set(x.chunks[c]!, x.id);
      }
      x = p >= 0 ? bodies[p] : undefined;
    }
  }

  // VN-EPH-005: the hot path. V8 passes numbers between functions as tagged values, so a float64 handed to a call it
  // does not inline is boxed, which allocates. The time therefore travels in `clock[0]`, and chunk search, segment
  // search and the Clenshaw recurrence are written out in this one function; only objects and small integers cross
  // a call boundary.
  const clock = new Float64Array(1);
  /** Set while peek runs: missing chunks are not requested. */
  let quiet = false;
  /** Set by `relative` on "ok": the index of the body the state it wrote is relative to (the chunk's centre). */
  let relParent = -1;

  function relative(b: Body, out: Float64Array, o: number): EvalStatus {
    if (b.origin) {
      for (let k = 0; k < 6; k++) out[o + k] = 0;
      relParent = -1;
      return "ok";
    }
    const t = clock[0]!;
    const starts = b.starts;
    const nc = starts.length - 1; // starts holds every chunk start plus the last end
    if (nc < 1 || !(t >= starts[0]!) || !(t <= starts[nc]!)) return "outside";
    let lo = 0;
    let hi = nc - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= t) lo = mid;
      else hi = mid - 1;
    }
    const slot = b.chunks[lo]!;
    if (slot.state !== LOADED) {
      if (slot.state === EMPTY && !quiet) requestQuietly(b.id, slot);
      return slot.state === FAILED ? "error" : "loading";
    }
    relParent = slot.parent;
    const f = slot.data!;
    const t0 = f.t0;
    let s = 0;
    let e = f.segmentCount - 1;
    while (s < e) {
      const mid = (s + e + 1) >> 1;
      if (t0[mid]! <= t) s = mid;
      else e = mid - 1;
    }
    if (isElementKind(f.kind)) {
      evaluateElementSegment(f, s, clock, out, o);
      return "ok";
    }
    const a0 = t0[s]!;
    const span = f.t1[s]! - a0;
    const tau = (2 * (t - a0)) / span - 1;
    const velScale = 2 / span;
    const n = f.degree + 1;
    const coeffs = f.coeffs;
    const tau2 = 2 * tau;
    for (let axis = 0; axis < 3; axis++) {
      const base = (s * 3 + axis) * n;
      let b1 = 0;
      let b2 = 0;
      let d1 = 0;
      let d2 = 0;
      for (let k = n - 1; k >= 1; k--) {
        const b0 = coeffs[base + k]! + tau2 * b1 - b2;
        const d0 = 2 * b1 + tau2 * d1 - d2;
        b2 = b1;
        b1 = b0;
        d2 = d1;
        d1 = d0;
      }
      out[o + axis] = coeffs[base]! + tau * b1 - b2;
      out[o + 3 + axis] = (b1 + tau * d1 - d2) * velScale;
    }
    return "ok";
  }

  function requestQuietly(objectId: number, slot: ChunkSlot): void {
    request(objectId, slot).catch(() => {
      /* reported through the status */
    });
  }

  function compose(b: Body, out: Float64Array, o: number): EvalStatus {
    const st = relative(b, out, o);
    if (st !== "ok") return st;
    const tmp = b.scratch;
    for (let p = relParent; p >= 0 && !bodies[p]!.origin; p = relParent) {
      const ps = relative(bodies[p]!, tmp, 0);
      if (ps !== "ok") return ps;
      for (let k = 0; k < 6; k++) out[o + k] = out[o + k]! + tmp[k]!;
    }
    return "ok";
  }

  /** State relative to the object's own centre, also where a chunk is stored about another one (T-113). */
  function relativeToCenter(b: Body, out: Float64Array, o: number): EvalStatus {
    const st = relative(b, out, o);
    if (st !== "ok" || relParent === b.parent) return st;
    const s = compose(b, out, o);
    if (s !== "ok") return s;
    const p = compose(bodies[b.parent]!, b.rel, 0);
    if (p !== "ok") return p;
    for (let k = 0; k < 6; k++) out[o + k] = out[o + k]! - b.rel[k]!;
    return "ok";
  }

  return {
    ids,
    has: (id) => index.has(id),
    name: (id) => body(id).name,
    center: (id) => {
      const b = body(id);
      return b.parent < 0 ? null : bodies[b.parent]!.id;
    },
    coverage: (id) => {
      const b = body(id);
      if (b.chunks.length === 0) return null;
      return { start: b.chunks[0]!.start, end: b.chunks[b.chunks.length - 1]!.end };
    },
    chunksAt(t, which) {
      const acc = new Set<ChunkSlot>();
      const owners = new Map<ChunkSlot, number>();
      for (const id of which ?? ids) collect(body(id), t, acc, owners);
      return [...acc].map((s) => ({ file: s.file, coverage: { start: s.start, end: s.end }, bytes: s.bytes }));
    },
    async load(t, which) {
      const acc = new Set<ChunkSlot>();
      const owners = new Map<ChunkSlot, number>();
      for (const id of which ?? ids) collect(body(id), t, acc, owners);
      await Promise.all([...acc].map((s) => (s.state === LOADED ? undefined : request(owners.get(s)!, s))));
    },
    relativeState(id, t, out, offset = 0) {
      clock[0] = t;
      return relativeToCenter(body(id), out, offset);
    },
    state(id, t, out, offset = 0) {
      clock[0] = t;
      return compose(body(id), out, offset);
    },
    peek(id, t, out, offset = 0) {
      clock[0] = t;
      quiet = true;
      const st = compose(body(id), out, offset);
      quiet = false;
      return st;
    },
    illustrativeEdge(id, t) {
      const b = body(id);
      if (b.chunks.length === 0) return undefined;
      return edgeFor(b.illustrative, { start: b.chunks[0]!.start, end: b.chunks[b.chunks.length - 1]!.end }, t);
    },
    illustrative(id, t, out, offset = 0) {
      const b = body(id);
      const edge = b.chunks.length === 0 ? undefined : this.illustrativeEdge(id, t);
      if (!edge || b.parent < 0) return "outside";
      const tmp = b.scratch;
      clock[0] = t;
      const st = compose(bodies[b.parent]!, tmp, 0);
      if (st !== "ok") return st;
      illustrativeState(edge, t, out, offset);
      for (let k = 0; k < 6; k++) out[offset + k] = out[offset + k]! + tmp[k]!;
      return "ok";
    },
  };
}
