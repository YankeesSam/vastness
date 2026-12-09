// T-187 (VN-EXT-024): a reader for NAIF DSK files (SPICE digital shape kernels) holding a type 2 plate model, the
// form the Dawn gravity team's Vesta model is published in (and NAIF's Eros, Itokawa and Lutetia). Pure: bytes in,
// a Shape out. Layout from the NAIF DAS, DLA and DSK required reading:
//  - DAS: 1024-byte records. Record 1, the file record: id word (8 chars), internal name (60), then the reserved and
//    comment record and character counts (4 ints at byte 68) and the binary format ("LTL-IEEE" at byte 84). Reserved
//    and comment records follow; then directory records, each 256 ints: backward and forward record pointers, the
//    logical address ranges of the char, double and int spaces (min, max each), the type of the first cluster
//    (1 char, 2 double, 3 int) and the record counts of the clusters it describes, each after the first signed by
//    the type's step from the one before (+1 the next type in the cycle char, double, int; -1 the one before).
//    Char records hold 1024 chars, double records 128 doubles, int records 256 ints.
//  - DLA: ints 1..3 are the format word and the first and last segment descriptor addresses; a descriptor is 8 ints
//    (backward, forward, int base, int size, double base, double size, char base, char size).
//  - DSK type 2: doubles at the segment's base: the 24-double DSK descriptor (surface, centre, class, type, frame,
//    coordinate system, ...), vertex bounds (6), voxel origin (3), voxel size (1), then the vertices (3 per vertex,
//    km, body-fixed). Ints: vertex count, plate count, ... and from the 11th the plates (3 per plate, 1-based,
//    counter-clockwise seen from outside).

import type { Shape } from "./parse.ts";

const RECORD = 1024;
const DESCRIPTOR = 24;
const VERTEX_AT = DESCRIPTOR + 6 + 3 + 1; // 0-based offset of the first vertex coordinate in the segment's doubles
const PLATE_AT = 10; // 0-based offset of the first plate in the segment's ints

export interface DskShape extends Shape {
  /** NAIF codes from the segment's descriptor. */
  centre: number;
  frame: number;
  surface: number;
}

type Kind = 1 | 2 | 3;
interface Cluster {
  kind: Kind;
  /** 0-based record index of the cluster's first record. */
  record: number;
  records: number;
  /** 1-based logical address of the cluster's first element. */
  first: number;
}

const PER_RECORD: Record<Kind, number> = { 1: RECORD, 2: RECORD / 8, 3: RECORD / 4 };

export function parseDsk(bytes: Uint8Array): DskShape {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (at: number, n: number): string => String.fromCharCode(...bytes.subarray(at, at + n));
  if (!text(0, 8).startsWith("DAS/DSK")) throw new Error(`not a DSK file: id word "${text(0, 8)}"`);
  if (text(84, 8) !== "LTL-IEEE") throw new Error(`DSK: binary format "${text(84, 8)}", only LTL-IEEE is read`);
  const reserved = view.getInt32(68, true);
  const comments = view.getInt32(76, true);

  const clusters: Cluster[] = [];
  const next: Record<Kind, number> = { 1: 1, 2: 1, 3: 1 };
  let dir = 1 + reserved + comments; // 0-based index of the first directory record
  for (let guard = 0; dir > 0 && guard < 1e6; guard++) {
    const at = dir * RECORD;
    const word = (i: number): number => view.getInt32(at + 4 * i, true);
    let kind = word(8) as Kind;
    let record = dir + 1;
    for (let i = 9; i < 256; i++) {
      const n = word(i);
      if (n === 0) break;
      if (i > 9) kind = (((((kind - 1 + Math.sign(n)) % 3) + 3) % 3) + 1) as Kind;
      const records = Math.abs(n);
      clusters.push({ kind, record, records, first: next[kind] });
      next[kind] += records * PER_RECORD[kind];
      record += records;
    }
    const forward = word(1);
    dir = forward > 0 ? forward - 1 : 0;
  }

  const locate = (kind: Kind, address: number, size: number): number => {
    for (const c of clusters) {
      if (c.kind !== kind || address < c.first || address >= c.first + c.records * PER_RECORD[kind]) continue;
      return c.record * RECORD + (address - c.first) * size;
    }
    throw new Error(`DSK: ${kind === 2 ? "double" : "int"} address ${address} is in no cluster`);
  };
  // Elements of one kind are contiguous inside a cluster; read runs cluster by cluster.
  const int = (a: number): number => view.getInt32(locate(3, a, 4), true);
  const double = (a: number): number => view.getFloat64(locate(2, a, 8), true);

  const first = int(2);
  if (int(first + 1) !== -1) throw new Error("DSK: several segments; only single-segment files are read");
  const ibase = int(first + 2);
  const dbase = int(first + 4);
  const descriptor = Array.from({ length: DESCRIPTOR }, (_, k) => double(dbase + 1 + k));
  const [surface, centre, , type, frame] = descriptor as [number, number, number, number, number];
  if (type !== 2) throw new Error(`DSK: segment type ${type}, only type 2 (plates) is read`);
  const nv = int(ibase + 1);
  const np = int(ibase + 2);
  const position = new Float64Array(3 * nv);
  for (let k = 0; k < 3 * nv; k++) position[k] = double(dbase + VERTEX_AT + 1 + k);
  const index = new Uint32Array(3 * np);
  for (let k = 0; k < 3 * np; k++) {
    const v = int(ibase + PLATE_AT + 1 + k);
    if (v < 1 || v > nv) throw new Error(`DSK: plate ${Math.floor(k / 3) + 1} names vertex ${v} of ${nv}`);
    index[k] = v - 1;
  }
  return { position, index, centre, frame, surface };
}
