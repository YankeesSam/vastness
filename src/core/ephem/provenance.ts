// VN-INF-023 (T-277): where a number comes from. public/ephem/provenance.json is the part of the manifest the
// info panel shows on request (query, retrieval date, source, fit error per file), written with the manifest by
// tools/ephem/main.ts; public/ephem/refresh.json is the last refresh's comparison per object (tools/ephem/refresh.ts).

const SUN = 10;
const EARTH = 399;

export interface ProvenanceChunk {
  /** Coverage, TDB seconds since J2000. */
  start: number;
  end: number;
  /** Largest stored fit error in this file, km. */
  km: number;
  /** The centre and Horizons target, where they are not the object's own (T-113; planet-centre fallbacks). */
  center?: number;
  target?: number;
}

export interface ProvenanceObject {
  name: string;
  center: number;
  /** The query parameters that differ between objects: COMMAND, CENTER, STEP_SIZE. */
  query: Record<string, string>;
  retrieved: string;
  /** Horizons' own name for the trajectory solution. */
  source: string;
  tolerance_km: number;
  chunks: ProvenanceChunk[];
}

export interface ProvenanceFile {
  /** The query parameters every object shares. */
  query: Record<string, string>;
  objects: Record<string, ProvenanceObject>;
}

export interface RefreshRecord {
  id: number;
  /** The day Horizons was asked again (UTC). */
  retrieved: string;
  /** Largest position change against the version it replaced, km, and when (TDB s); null when nothing was comparable. */
  max_km: number | null;
  epoch: number | null;
}

export interface RefreshFile {
  objects: RefreshRecord[];
}

/** The stored file that covers t (the later one on a boundary), or null outside the coverage. */
export function chunkProvenance(o: ProvenanceObject, t: number): ProvenanceChunk | null {
  let found: ProvenanceChunk | null = null;
  for (const c of o.chunks) if (c.start <= t && t <= c.end) found = c;
  return found;
}

/** Horizons IDs from the object down to (not including) the Sun, each the centre of the one before at t. */
function chain(file: ProvenanceFile, id: number, t: number, parent?: number): number[] {
  const ids: number[] = [];
  for (let x = id; x !== SUN && !ids.includes(x);) {
    ids.push(x);
    const o = file.objects[String(x)];
    const next = o ? (chunkProvenance(o, t)?.center ?? o.center) : x === id ? parent : undefined;
    if (next === undefined) break;
    x = next;
  }
  return ids;
}

/**
 * The objects whose stored positions a read-out of `id` is made from, `id` first: its own chain of centres for a
 * read-out from the Sun; for one from Earth, what the object's and Earth's chains do not share (the shared part
 * cancels). `parent` is the body an object without an ephemeris of its own (satellite, landing site) is placed about.
 */
export function readoutObjects(
  file: ProvenanceFile,
  id: number,
  t: number,
  from: "sun" | "earth",
  parent?: number,
): number[] {
  const own = chain(file, id, t, parent);
  if (from === "sun") return own;
  const earth = chain(file, EARTH, t);
  return [...own.filter((x) => !earth.includes(x)), ...earth.filter((x) => !own.includes(x))];
}

/** The Horizons query behind one stored file, as the pipeline sent it (start and stop times aside). */
export function horizonsQuery(file: ProvenanceFile, o: ProvenanceObject, c: ProvenanceChunk): string {
  const q: Record<string, string> = { ...file.query, ...o.query };
  if (c.center !== undefined) q.CENTER = `'500@${c.center}'`;
  if (c.target !== undefined) q.COMMAND = `'${c.target}'`;
  const first = ["COMMAND", "CENTER", "STEP_SIZE"];
  const keys = [...first.filter((k) => k in q), ...Object.keys(q).filter((k) => !first.includes(k))];
  return keys.map((k) => `${k}=${q[k]!.replaceAll(" | ", " or ")}`).join(" ");
}

/** The TDB calendar date of t, YYYY-MM-DD. */
export function tdbDate(t: number): string {
  return new Date(Date.UTC(2000, 0, 1, 12) + t * 1000).toISOString().slice(0, 10);
}
