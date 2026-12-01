// T-105 (VN-EXT-010): reads MPCORB records and picks the small bodies to ship. Pure.

import { AU_KM, BODIES } from "../../src/core/constants.ts";
import { epochSeconds, packedEpochJd, POPULATIONS, type SmallBody } from "../../src/core/smallbodies/pack.ts";

export interface MpcRecord {
  /** Packed designation. */
  id: string;
  h: number;
  epoch: string;
  a: number;
  e: number;
  /** Degrees. */
  i: number;
  node: number;
  peri: number;
  m: number;
  oppositions: number;
}

/** One MPCORB line (columns as MPOrbitFormat.html gives them), or null when it has no full orbit. */
export function parseRecord(line: string): MpcRecord | null {
  if (line.length < 160) return null;
  const num = (from: number, to: number): number => {
    const s = line.slice(from - 1, to).trim();
    return s === "" ? NaN : Number(s);
  };
  const r: MpcRecord = {
    id: line.slice(0, 7).trim(),
    h: num(9, 13),
    epoch: line.slice(20, 25),
    m: num(27, 35),
    peri: num(38, 46),
    node: num(49, 57),
    i: num(60, 68),
    e: num(71, 79),
    a: num(93, 103),
    oppositions: num(124, 126),
  };
  for (const k of ["h", "m", "peri", "node", "i", "e", "a"] as const) if (!Number.isFinite(r[k])) return null;
  return r.a > 0 && r.e >= 0 && r.e < 1 ? r : null;
}

const index = (key: (typeof POPULATIONS)[number]["key"]): number => POPULATIONS.findIndex((p) => p.key === key);

/** The population by orbit: near-Earth q < 1.3 au; the rest by semi-major axis (au) and eccentricity. */
export function population(r: Pick<MpcRecord, "a" | "e">): number {
  const q = r.a * (1 - r.e);
  if (q < 1.3) return index("neo");
  if (r.a >= 30.1) return index("kuiper");
  if (r.a >= 5.05 && r.a <= 5.35 && r.e < 0.3) return index("trojan");
  if (r.a >= 3.7 && r.a <= 4.1 && r.e <= 0.35) return index("hilda");
  if (r.a < 3.7 && q > 1.5) return index("main");
  return index("other");
}

/** How many of each population to ship (POPULATIONS order): 50,000 together. */
export const QUOTA: readonly number[] = [34_000, 2500, 4000, 4500, 3500, 1500];

/** Objects drawn from Horizons already (data/catalog.json dwarf planets), by packed MPC number. */
export const DRAWN_ELSEWHERE: ReadonlySet<string> = new Set(["00001", "D4340", "D6108", "D6199", "D6472"]);

/**
 * The brightest of each population (smallest H, ties by designation) with at least two oppositions, ordered so that
 * every prefix holds each population in proportion.
 */
export function selectBodies(records: Iterable<MpcRecord>, quota = QUOTA): MpcRecord[] {
  const pools: MpcRecord[][] = quota.map(() => []);
  for (const r of records) if (r.oppositions >= 2 && !DRAWN_ELSEWHERE.has(r.id)) pools[population(r)]!.push(r);
  const ranked = pools.flatMap((pool, p) => {
    pool.sort((x, y) => x.h - y.h || (x.id < y.id ? -1 : 1));
    const kept = pool.slice(0, quota[p]);
    return kept.map((r, k) => ({ r, p, f: (k + 0.5) / kept.length }));
  });
  return ranked.sort((x, y) => x.f - y.f || x.p - y.p).map((x) => x.r);
}

/** The records as packed-file bodies, all at the most common epoch (mean anomalies carried there by Kepler motion). */
export function toBodies(records: readonly MpcRecord[]): { bodies: SmallBody[]; epoch: string } {
  const count = new Map<string, number>();
  for (const r of records) count.set(r.epoch, (count.get(r.epoch) ?? 0) + 1);
  const epoch = [...count].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))[0]![0];
  const t = epochSeconds(packedEpochJd(epoch));
  const deg = Math.PI / 180;
  const bodies = records.map((r) => {
    const a = r.a * AU_KM;
    const n = Math.sqrt(BODIES[10].gmKm3S2 / (a * a * a));
    return {
      a: r.a,
      e: r.e,
      i: r.i * deg,
      node: r.node * deg,
      peri: r.peri * deg,
      m: r.m * deg + n * (t - epochSeconds(packedEpochJd(r.epoch))),
      pop: population(r),
    };
  });
  return { bodies, epoch };
}
