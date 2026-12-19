// T-263 (VN-EXT-034): a small reader for the HDF5 files NCEI ships the GOES-R XRS flare summaries in (netCDF-4).
// It reads one-dimensional datasets from the root group, nothing more: superblock version 2 or 3, version 2 object
// headers with continuation blocks, links stored compact (link messages) or dense (a fractal heap with one direct
// root block, found through its version 2 B-tree), chunked layout version 3 with a version 1 B-tree chunk index,
// the deflate filter, and fixed-point, floating-point and variable-length string types (the latter from global heap
// collections). Anything else throws with what it met, so a format change upstream stops the pipeline loudly.
// Pure: it takes the file's bytes. Format: https://docs.hdfgroup.org/hdf5/develop/_f_m_t3.html

import { inflateSync } from "node:zlib";

export type Column = number[] | string[];

const UNDEF = 0xffffffffffffffffn;

class Reader {
  readonly bytes: Uint8Array;
  readonly v: DataView;
  readonly so: number;
  readonly sl: number;
  constructor(bytes: Uint8Array, so = 8, sl = 8) {
    this.bytes = bytes;
    this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.so = so;
    this.sl = sl;
  }
  u8(p: number): number {
    return this.v.getUint8(p);
  }
  u16(p: number): number {
    return this.v.getUint16(p, true);
  }
  u32(p: number): number {
    return this.v.getUint32(p, true);
  }
  uN(p: number, n: number): number {
    let x = 0;
    for (let i = n - 1; i >= 0; i--) x = x * 256 + this.u8(p + i);
    return x;
  }
  /** An address (size of offsets), or -1 for the undefined address. */
  addr(p: number): number {
    if (this.so === 8 && this.v.getBigUint64(p, true) === UNDEF) return -1;
    return this.uN(p, this.so);
  }
  len(p: number): number {
    return this.uN(p, this.sl);
  }
  sig(p: number): string {
    return String.fromCharCode(...this.bytes.subarray(p, p + 4));
  }
  expect(p: number, s: string): void {
    if (this.sig(p) !== s) throw new Error(`hdf5: expected ${s} at ${p}, found ${JSON.stringify(this.sig(p))}`);
  }
}

interface Message {
  type: number;
  at: number;
  size: number;
}

/** Every message of the object header at `addr` (version 2), continuation blocks followed. */
function headerMessages(r: Reader, addr: number): Message[] {
  r.expect(addr, "OHDR");
  if (r.u8(addr + 4) !== 2) throw new Error(`hdf5: object header version ${r.u8(addr + 4)} at ${addr}`);
  const flags = r.u8(addr + 5);
  let p = addr + 6;
  if (flags & 0x20) p += 16;
  if (flags & 0x10) p += 4;
  const sizeBytes = 1 << (flags & 3);
  const chunk0 = r.uN(p, sizeBytes);
  p += sizeBytes;
  const out: Message[] = [];
  const blocks: Array<[number, number]> = [[p, p + chunk0]];
  for (let b = 0; b < blocks.length; b++) {
    let [q, end] = blocks[b]!;
    while (q + 4 <= end) {
      const type = r.u8(q);
      const size = r.u16(q + 1);
      const mflags = r.u8(q + 3);
      q += 4 + (flags & 0x04 ? 2 : 0);
      if (q + size > end) break;
      if (type === 0x10) {
        const cont = r.addr(q);
        r.expect(cont, "OCHK");
        // the block ends with a 4-byte checksum
        blocks.push([cont + 4, cont + r.len(q + r.so) - 4]);
      } else if (type !== 0) {
        if (mflags & 0x02) throw new Error(`hdf5: shared message type ${type} at ${q} is not read`);
        out.push({ type, at: q, size });
      }
      q += size;
    }
  }
  return out;
}

/** A link message: [name, object header address] for hard links, null for others. */
function linkMessage(r: Reader, p: number): [string, number] | null {
  if (r.u8(p) !== 1) throw new Error(`hdf5: link message version ${r.u8(p)}`);
  const flags = r.u8(p + 1);
  let q = p + 2;
  let linkType = 0;
  if (flags & 0x08) linkType = r.u8(q++);
  if (flags & 0x04) q += 8;
  if (flags & 0x10) q += 1;
  const lenBytes = 1 << (flags & 3);
  const nameLen = r.uN(q, lenBytes);
  q += lenBytes;
  const name = new TextDecoder().decode(r.bytes.subarray(q, q + nameLen));
  q += nameLen;
  return linkType === 0 ? [name, r.addr(q)] : null;
}

/** Links held densely: each record of the name-index B-tree points at a link message in the fractal heap. */
function denseLinks(r: Reader, heapAddr: number, btreeAddr: number): Map<string, number> {
  r.expect(heapAddr, "FRHP");
  let p = heapAddr + 5;
  const idLen = r.u16(p);
  const filterLen = r.u16(p + 2);
  if (filterLen !== 0) throw new Error("hdf5: filtered fractal heap");
  const hflags = r.u8(p + 4);
  p += 5 + 4 + r.sl + r.so + r.sl + r.so + 8 * r.sl;
  p += 2; // table width
  p += r.sl; // starting block size
  const maxDirect = r.len(p);
  p += r.sl;
  const maxHeapBits = r.u16(p);
  p += 2 + 2;
  const root = r.addr(p);
  const rows = r.u16(p + r.so);
  if (rows !== 0) throw new Error("hdf5: fractal heap with an indirect root block");
  r.expect(root, "FHDB");
  const offBytes = Math.ceil(maxHeapBits / 8);
  const lenBytes = Math.min(Math.ceil(Math.log2(maxDirect + 1) / 8), idLen - 1 - offBytes);
  void hflags;

  r.expect(btreeAddr, "BTHD");
  const type = r.u8(btreeAddr + 5);
  if (type !== 5) throw new Error(`hdf5: link name B-tree of type ${type}`);
  const recSize = r.u16(btreeAddr + 10);
  const depth = r.u16(btreeAddr + 12);
  if (depth !== 0) throw new Error("hdf5: link name B-tree deeper than one leaf");
  const leaf = r.addr(btreeAddr + 16);
  const count = r.u16(btreeAddr + 16 + r.so);
  const links = new Map<string, number>();
  if (count === 0) return links;
  r.expect(leaf, "BTLF");
  for (let i = 0; i < count; i++) {
    const rec = leaf + 6 + i * recSize;
    const id = rec + 4;
    if ((r.u8(id) & 0x30) !== 0) throw new Error("hdf5: a link held as a huge or tiny heap object");
    const off = r.uN(id + 1, offBytes);
    const link = linkMessage(r, root + off);
    void r.uN(id + 1 + offBytes, lenBytes);
    if (link) links.set(link[0], link[1]);
  }
  return links;
}

/** The root group's hard links by name. */
function rootLinks(r: Reader, rootAddr: number): Map<string, number> {
  const links = new Map<string, number>();
  for (const m of headerMessages(r, rootAddr)) {
    if (m.type === 0x06) {
      const l = linkMessage(r, m.at);
      if (l) links.set(l[0], l[1]);
    } else if (m.type === 0x02) {
      const flags = r.u8(m.at + 1);
      const q = m.at + 2 + (flags & 1 ? 8 : 0);
      const heap = r.addr(q);
      if (heap !== -1) for (const [k, v] of denseLinks(r, heap, r.addr(q + r.so))) links.set(k, v);
    }
  }
  return links;
}

interface Dtype {
  cls: number;
  size: number;
  signed: boolean;
  /** Variable-length string. */
  vstr: boolean;
}

function datatype(r: Reader, p: number): Dtype {
  const cv = r.u8(p);
  const cls = cv & 0x0f;
  const bits = r.u8(p + 1);
  const size = r.u32(p + 4);
  if (cls === 0 || cls === 1) {
    if (bits & 1) throw new Error("hdf5: big-endian data");
    return { cls, size, signed: (bits & 0x08) !== 0, vstr: false };
  }
  if (cls === 9) {
    if ((bits & 0x0f) !== 1) throw new Error("hdf5: variable-length sequence other than a string");
    return { cls, size, signed: false, vstr: true };
  }
  throw new Error(`hdf5: datatype class ${cls}`);
}

function dataspace(r: Reader, p: number): number[] {
  const version = r.u8(p);
  const rank = r.u8(p + 1);
  const start = version === 1 ? p + 8 : version === 2 ? p + 4 : -1;
  if (start < 0) throw new Error(`hdf5: dataspace version ${version}`);
  return Array.from({ length: rank }, (_, i) => r.len(start + i * r.sl));
}

function filters(r: Reader, p: number): number[] {
  const version = r.u8(p);
  const n = r.u8(p + 1);
  const ids: number[] = [];
  let q = p + (version === 1 ? 8 : 2);
  for (let i = 0; i < n; i++) {
    const id = r.u16(q);
    let nameLen = 0;
    q += 2;
    if (version === 1 || id >= 256) {
      nameLen = r.u16(q);
      q += 2;
    }
    q += 2; // flags
    const nv = r.u16(q);
    q += 2;
    q += version === 1 ? Math.ceil(nameLen / 8) * 8 : nameLen;
    q += 4 * nv + (version === 1 && nv % 2 === 1 ? 4 : 0);
    ids.push(id);
  }
  for (const id of ids) if (id !== 1 && id !== 2) throw new Error(`hdf5: filter ${id} (deflate and shuffle are read)`);
  return ids;
}

/** Undo the shuffle filter: byte k of every element was stored together. */
function unshuffle(data: Uint8Array, size: number): Uint8Array {
  const n = Math.floor(data.length / size);
  const out = new Uint8Array(data.length);
  for (let k = 0; k < size; k++) for (let i = 0; i < n; i++) out[i * size + k] = data[k * n + i]!;
  out.set(data.subarray(n * size), n * size);
  return out;
}

/** Chunks of a one-dimensional dataset from its version 1 B-tree: [element offset, address, stored size]. */
function chunks(r: Reader, addr: number, out: Array<[number, number, number]> = []): Array<[number, number, number]> {
  r.expect(addr, "TREE");
  const level = r.u8(addr + 5);
  const used = r.u16(addr + 6);
  let p = addr + 8 + 2 * r.so;
  const keySize = 8 + 2 * 8; // size, filter mask, one dimension offset plus the element-size offset
  for (let i = 0; i < used; i++) {
    const size = r.u32(p);
    const offset = r.uN(p + 8, 8);
    const child = r.addr(p + keySize);
    if (level > 0) chunks(r, child, out);
    else out.push([offset, child, size]);
    p += keySize + r.so;
  }
  return out;
}

/** One global heap object's bytes. */
function heapObject(r: Reader, collection: number, index: number, cache: Map<number, Map<number, Uint8Array>>) {
  let objects = cache.get(collection);
  if (!objects) {
    r.expect(collection, "GCOL");
    objects = new Map();
    const end = collection + r.len(collection + 8);
    let p = collection + 8 + r.sl;
    while (p + 8 + r.sl <= end) {
      const idx = r.u16(p);
      if (idx === 0) break;
      const size = r.len(p + 8);
      const data = p + 8 + r.sl;
      objects.set(idx, r.bytes.subarray(data, data + size));
      p = data + Math.ceil(size / 8) * 8;
    }
    cache.set(collection, objects);
  }
  const o = objects.get(index);
  if (!o) throw new Error(`hdf5: global heap object ${index} not in collection ${collection}`);
  return o;
}

function decode(r: Reader, t: Dtype, raw: Uint8Array, n: number, heaps: Map<number, Map<number, Uint8Array>>): Column {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (t.vstr) {
    const out: string[] = [];
    const dec = new TextDecoder();
    for (let i = 0; i < n; i++) {
      const p = i * t.size;
      const len = v.getUint32(p, true);
      if (len === 0) {
        out.push("");
        continue;
      }
      const sub = new Reader(raw, r.so, r.sl);
      const coll = sub.addr(p + 4);
      const idx = v.getUint32(p + 4 + r.so, true);
      out.push(dec.decode(heapObject(r, coll, idx, heaps).subarray(0, len)).replace(/\0+$/, ""));
    }
    return out;
  }
  const out: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * t.size;
    if (t.cls === 1) out[i] = t.size === 4 ? v.getFloat32(p, true) : v.getFloat64(p, true);
    else if (t.size === 1) out[i] = t.signed ? v.getInt8(p) : v.getUint8(p);
    else if (t.size === 2) out[i] = t.signed ? v.getInt16(p, true) : v.getUint16(p, true);
    else if (t.size === 4) out[i] = t.signed ? v.getInt32(p, true) : v.getUint32(p, true);
    else out[i] = Number(t.signed ? v.getBigInt64(p, true) : v.getBigUint64(p, true));
  }
  return out;
}

/** The root group's one-dimensional datasets, by name, as plain arrays. */
export function readHdf5Columns(bytes: Uint8Array): Map<string, Column> {
  const head = new Reader(bytes);
  if (head.u32(0) !== 0x46444889 || head.u32(4) !== 0x0a1a0a0d) throw new Error("hdf5: not an HDF5 file");
  const sv = head.u8(8);
  if (sv !== 2 && sv !== 3) throw new Error(`hdf5: superblock version ${sv}`);
  const r = new Reader(bytes, head.u8(9), head.u8(10));
  const base = r.addr(12);
  if (base !== 0) throw new Error("hdf5: base address not 0");
  const root = r.addr(12 + 3 * r.so);
  const heaps = new Map<number, Map<number, Uint8Array>>();
  const out = new Map<string, Column>();
  for (const [name, addr] of [...rootLinks(r, root)].sort((a, b) => a[0].localeCompare(b[0]))) {
    let shape: number[] | null = null;
    let type: Dtype | null = null;
    let layout = -1;
    let pipeline: number[] = [];
    for (const m of headerMessages(r, addr)) {
      if (m.type === 0x01) shape = dataspace(r, m.at);
      else if (m.type === 0x03) type = datatype(r, m.at);
      else if (m.type === 0x0b) pipeline = filters(r, m.at);
      else if (m.type === 0x08) layout = m.at;
    }
    if (!shape || !type || layout < 0) continue; // a group or a named type, not a dataset
    if (shape.length !== 1) throw new Error(`hdf5: ${name} has ${shape.length} dimensions`);
    const n = shape[0]!;
    if (r.u8(layout) !== 3) throw new Error(`hdf5: ${name}: layout version ${r.u8(layout)}`);
    const cls = r.u8(layout + 1);
    const raw = new Uint8Array(n * type.size);
    if (cls === 2) {
      const btree = r.addr(layout + 3);
      const chunkLen = r.u32(layout + 3 + r.so);
      if (btree !== -1) {
        for (const [off, at, size] of chunks(r, btree)) {
          let data = bytes.subarray(at, at + size);
          for (const f of [...pipeline].reverse())
            data = f === 1 ? new Uint8Array(inflateSync(data)) : unshuffle(data, type.size);
          const keep = Math.min(chunkLen, n - off) * type.size;
          raw.set(data.subarray(0, keep), off * type.size);
        }
      }
    } else if (cls === 1) {
      const at = r.addr(layout + 2);
      if (at !== -1) raw.set(bytes.subarray(at, at + n * type.size));
    } else if (cls === 0) {
      const size = r.u16(layout + 2);
      raw.set(bytes.subarray(layout + 4, layout + 4 + size));
    } else throw new Error(`hdf5: ${name}: layout class ${cls}`);
    out.set(name, decode(r, type, raw, n, heaps));
  }
  return out;
}
