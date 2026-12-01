// T-096: reducing a spacecraft model at build time: triangles merged by texture, welded on an integer grid, simplified
// to a triangle budget, normals rebuilt with a crease angle, and written as binary glTF (KHR_mesh_quantization, WebP
// textures) that needs no decoder. Pure: the textures come in already encoded.

import { MeshoptSimplifier } from "three/examples/jsm/libs/meshopt_simplifier.module.js";
import type { Image, Part } from "./glb.ts";

/** Grid steps across the model's bounding radius. */
export const STEPS = 32767;
const CREASE_COS = Math.cos((40 * Math.PI) / 180);

export interface Mesh {
  /** Integer grid positions, 3 per vertex. */
  position: Int16Array;
  /** Per vertex, 4 components padded, -127..127. */
  normal: Int8Array;
  /** Linear RGBA, 0..255. */
  colour: Uint8Array;
  uv: Float32Array | null;
  index: Uint32Array;
  /** Index into the model's images, or -1. */
  image: number;
}

export interface Reduced {
  meshes: Mesh[];
  /** Bounding radius about the model's centroid, m. */
  radiusM: number;
  /** The bounding box's edges, m. */
  sizeM: [number, number, number];
  triangles: number;
}

interface Welded {
  grid: number[];
  colour: number[];
  uv: number[] | null;
  index: number[];
  image: number;
}

function weld(parts: Part[], image: number, centre: number[], step: number): Welded {
  const seen = new Map<string, number>();
  const out: Welded = { grid: [], colour: [], uv: image >= 0 ? [] : null, index: [], image };
  for (const p of parts) {
    const map = new Int32Array(p.position.length / 3);
    for (let k = 0; k < map.length; k++) {
      const g = [0, 1, 2].map((r) => Math.round((p.position[3 * k + r]! - centre[r]!) / step));
      const c = [0, 1, 2].map((r) => Math.round(255 * Math.min(1, Math.max(0, p.colour[3 * k + r]!))));
      const uv = out.uv ? [p.uv![2 * k]!, p.uv![2 * k + 1]!].map((x) => Math.round(x * 8192) / 8192) : [];
      const key = [...g, ...c, ...uv].join();
      let v = seen.get(key);
      if (v === undefined) {
        v = out.grid.length / 3;
        seen.set(key, v);
        out.grid.push(...g);
        out.colour.push(...c);
        out.uv?.push(...uv);
      }
      map[k] = v;
    }
    for (let t = 0; t < p.index.length; t += 3) {
      const [a, b, c] = [map[p.index[t]!]!, map[p.index[t + 1]!]!, map[p.index[t + 2]!]!];
      if (a !== b && b !== c && a !== c) out.index.push(a, b, c);
    }
  }
  return out;
}

/** The index list reduced to about `target` triangles (edge collapse, then clustering where that gets stuck). */
export async function simplify(position: ArrayLike<number>, index: number[], target: number): Promise<number[]> {
  if (index.length / 3 <= target) return index;
  await MeshoptSimplifier.ready;
  const pos = Float32Array.from(position);
  const idx = Uint32Array.from(index);
  const [a] = MeshoptSimplifier.simplify(idx, pos, 3, 3 * target, 0.02, ["Prune"]);
  let best = a;
  // Prune can stop short on many small closed parts; clustering always reaches the target.
  if (a.length > 3 * target * 1.1) [best] = MeshoptSimplifier.simplifySloppy(a, pos, 3, null, 3 * target, 1);
  return Array.from(best);
}

/** Splits vertices at creases and gives each its area-weighted normal; drops unused vertices and empty triangles. */
export function crease(w: Welded): Mesh {
  const n = w.index.length / 3;
  const face = new Float64Array(3 * n);
  const unit = new Float64Array(3 * n);
  const keep: number[] = [];
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => 3 * w.index[3 * t + k]!) as [number, number, number];
    const u = [0, 1, 2].map((k) => w.grid[b + k]! - w.grid[a + k]!);
    const v = [0, 1, 2].map((k) => w.grid[c + k]! - w.grid[a + k]!);
    const x = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const l = Math.hypot(...x);
    if (l === 0) continue;
    keep.push(t);
    for (let k = 0; k < 3; k++) {
      face[3 * t + k] = x[k]!;
      unit[3 * t + k] = x[k]! / l;
    }
  }
  // faces around each grid point, whatever their texture coordinates or colour
  const around = new Map<string, number[]>();
  const keyOf = (v: number): string => `${w.grid[3 * v]},${w.grid[3 * v + 1]},${w.grid[3 * v + 2]}`;
  for (const t of keep)
    for (let k = 0; k < 3; k++) {
      const key = keyOf(w.index[3 * t + k]!);
      const l = around.get(key);
      if (l) l.push(t);
      else around.set(key, [t]);
    }
  const seen = new Map<string, number>();
  const position: number[] = [];
  const normal: number[] = [];
  const colour: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const t of keep)
    for (let k = 0; k < 3; k++) {
      const v = w.index[3 * t + k]!;
      const s = [0, 0, 0];
      for (const f of around.get(keyOf(v))!) {
        const dot =
          unit[3 * f]! * unit[3 * t]! + unit[3 * f + 1]! * unit[3 * t + 1]! + unit[3 * f + 2]! * unit[3 * t + 2]!;
        if (dot >= CREASE_COS) for (let r = 0; r < 3; r++) s[r]! += face[3 * f + r]!;
      }
      const l = Math.hypot(...s) || 1;
      const q = s.map((x) => Math.round((127 * x) / l) + 0);
      const key = `${v},${q.join()}`;
      let o = seen.get(key);
      if (o === undefined) {
        o = position.length / 3;
        seen.set(key, o);
        for (let r = 0; r < 3; r++) position.push(w.grid[3 * v + r]!);
        normal.push(q[0]!, q[1]!, q[2]!, 0);
        colour.push(w.colour[3 * v]!, w.colour[3 * v + 1]!, w.colour[3 * v + 2]!, 255);
        if (w.uv) uv.push(w.uv[2 * v]!, w.uv[2 * v + 1]!);
      }
      index.push(o);
    }
  return {
    position: Int16Array.from(position),
    normal: Int8Array.from(normal),
    colour: Uint8Array.from(colour),
    uv: w.uv ? Float32Array.from(uv) : null,
    index: Uint32Array.from(index),
    image: w.image,
  };
}

/** The unit cube about the origin Blender starts every scene with, left in some of the published models. */
export function isDefaultCube(p: Part): boolean {
  return p.index.length === 36 && p.position.every((x) => Math.abs(Math.abs(x) - 0.5) < 1e-3);
}

/**
 * Thousands of coplanar solar cells replaced by one polygon per side of the bus: the convex hull of each side (by the
 * sign of z) in the plane of constant y, `lift` out along -y, in the cells' mean colour.
 */
export function cellSheets(cells: Part[], lift: number): Part[] {
  const out: Part[] = [];
  const y = cells[0]!.position[1]! - lift;
  const mean = [0, 0, 0];
  let n = 0;
  for (const p of cells)
    for (let k = 0; k < p.colour.length; k += 3, n++) for (let r = 0; r < 3; r++) mean[r]! += p.colour[k + r]!;
  for (const side of [-1, 1]) {
    const pts = cells
      .flatMap((p) =>
        Array.from({ length: p.position.length / 3 }, (_, k) => [p.position[3 * k]!, p.position[3 * k + 2]!]),
      )
      .filter(([, z]) => z! * side > 0)
      .sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!) as [number, number][];
    const cross = (o: number[], a: number[], b: number[]): number =>
      (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
    const half = (list: [number, number][]): [number, number][] => {
      const h: [number, number][] = [];
      for (const q of list) {
        while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop();
        h.push(q);
      }
      h.pop();
      return h;
    };
    // counter-clockwise in (x, z) is clockwise seen from +y: facing -y
    const hull = [...half(pts), ...half([...pts].reverse())];
    const index: number[] = [];
    for (let k = 1; k + 1 < hull.length; k++) index.push(0, k, k + 1);
    out.push({
      position: Float32Array.from(hull.flatMap(([x, z]) => [x, y, z])),
      normal: Float32Array.from(hull.flatMap(() => [0, -1, 0])),
      uv: null,
      colour: Float32Array.from(hull.flatMap(() => mean.map((c) => c / n))),
      index: Uint32Array.from(index),
      image: -1,
      material: "cells",
      keep: true,
    });
  }
  return out;
}

/** Area-weighted centroid of the triangles: within the bus, whatever booms stick out. */
function centroid(parts: Part[]): number[] {
  const sum = [0, 0, 0];
  let area = 0;
  for (const p of parts)
    for (let t = 0; t < p.index.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * p.index[t + k]!) as [number, number, number];
      const u = [0, 1, 2].map((k) => p.position[b + k]! - p.position[a + k]!);
      const v = [0, 1, 2].map((k) => p.position[c + k]! - p.position[a + k]!);
      const w = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!);
      area += w;
      for (let k = 0; k < 3; k++) sum[k]! += (w * (p.position[a + k]! + p.position[b + k]! + p.position[c + k]!)) / 3;
    }
  return sum.map((x) => x / (area || 1));
}

/** Merges, welds, simplifies to `budget` triangles and rebuilds normals; `metres` is the source unit in metres. */
export async function reduce(parts: Part[], metres: number, budget: number): Promise<Reduced> {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const centre = centroid(parts);
  let radius = 0;
  for (const p of parts)
    for (const i of p.index) {
      for (let r = 0; r < 3; r++) {
        lo[r] = Math.min(lo[r]!, p.position[3 * i + r]!);
        hi[r] = Math.max(hi[r]!, p.position[3 * i + r]!);
      }
      radius = Math.max(radius, Math.hypot(...[0, 1, 2].map((r) => p.position[3 * i + r]! - centre[r]!)));
    }
  const groups: { w: Welded; keep: boolean }[] = [];
  for (const image of [...new Set(parts.map((p) => p.image))].sort((a, b) => a - b))
    for (const keep of [false, true]) {
      const own = parts.filter((p) => p.image === image && !!p.keep === keep);
      if (own.length) groups.push({ w: weld(own, image, centre, radius / STEPS), keep });
    }
  const total = groups.reduce((s, g) => s + g.w.index.length / 3, 0);
  const meshes: Mesh[] = [];
  for (const { w, keep } of groups) {
    const target = Math.max(2, Math.floor((budget * w.index.length) / 3 / total));
    if (!keep && total > budget) w.index = await simplify(w.grid, w.index, target);
    const m = crease(w);
    if (m.index.length) meshes.push(m);
  }
  return {
    meshes,
    radiusM: radius * metres,
    sizeM: [0, 1, 2].map((r) => (hi[r]! - lo[r]!) * metres) as [number, number, number],
    triangles: meshes.reduce((s, m) => s + m.index.length / 3, 0),
  };
}

/** Binary glTF in metres, centred on the model's centroid; deterministic bytes. */
export function writeGlb(r: Reduced, images: ReadonlyMap<number, Image>): Uint8Array {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const view = (bytes: Uint8Array, extra: object): number => {
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: bytes.length, ...extra });
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(bytes, new Uint8Array(pad));
    length += bytes.length + pad;
    return bufferViews.length - 1;
  };
  const raw = (a: Int16Array | Int8Array | Uint8Array | Uint16Array | Uint32Array): Uint8Array =>
    new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const ARRAY = 34962;
  const ELEMENT = 34963;
  const used = [...new Set(r.meshes.map((m) => m.image))].filter((i) => i >= 0);
  const primitives = r.meshes.map((m) => {
    const count = m.position.length / 3;
    const pos = new Int16Array(4 * count);
    const min = [32767, 32767, 32767];
    const max = [-32767, -32767, -32767];
    for (let k = 0; k < count; k++)
      for (let c = 0; c < 3; c++) {
        const x = m.position[3 * k + c]!;
        pos[4 * k + c] = x;
        min[c] = Math.min(min[c]!, x);
        max[c] = Math.max(max[c]!, x);
      }
    const add = (a: object): number => accessors.push(a) - 1;
    const attributes: Record<string, number> = {
      POSITION: add({
        bufferView: view(raw(pos), { byteStride: 8, target: ARRAY }),
        componentType: 5122,
        normalized: true,
        count,
        type: "VEC3",
        min,
        max,
      }),
      NORMAL: add({
        bufferView: view(raw(m.normal), { byteStride: 4, target: ARRAY }),
        componentType: 5120,
        normalized: true,
        count,
        type: "VEC3",
      }),
      COLOR_0: add({
        bufferView: view(raw(m.colour), { byteStride: 4, target: ARRAY }),
        componentType: 5121,
        normalized: true,
        count,
        type: "VEC4",
      }),
    };
    if (m.uv)
      attributes.TEXCOORD_0 = add({
        bufferView: view(new Uint8Array(m.uv.buffer, m.uv.byteOffset, m.uv.byteLength), {
          byteStride: 8,
          target: ARRAY,
        }),
        componentType: 5126,
        count,
        type: "VEC2",
      });
    const short = count <= 65535;
    const indices = add({
      bufferView: view(raw(short ? Uint16Array.from(m.index) : m.index), { target: ELEMENT }),
      componentType: short ? 5123 : 5125,
      count: m.index.length,
      type: "SCALAR",
    });
    return { attributes, indices, material: m.image < 0 ? used.length : used.indexOf(m.image) };
  });
  const imageViews = used.map((i) => {
    const im = images.get(i)!;
    return { bufferView: view(im.bytes, {}), mimeType: im.mime };
  });
  const pbr = { metallicFactor: 0, roughnessFactor: 1 };
  const json = {
    asset: { version: "2.0", generator: "Vastness tools/models" },
    extensionsRequired: ["KHR_mesh_quantization", ...(used.length ? ["EXT_texture_webp"] : [])],
    extensionsUsed: ["KHR_mesh_quantization", ...(used.length ? ["EXT_texture_webp"] : [])],
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, scale: [r.radiusM, r.radiusM, r.radiusM] }],
    meshes: [{ primitives }],
    materials: [
      ...used.map((_, k) => ({ doubleSided: true, pbrMetallicRoughness: { ...pbr, baseColorTexture: { index: k } } })),
      { doubleSided: true, pbrMetallicRoughness: pbr },
    ],
    ...(used.length
      ? {
          textures: used.map((_, k) => ({ extensions: { EXT_texture_webp: { source: k } } })),
          images: imageViews,
        }
      : {}),
    buffers: [{ byteLength: length }],
    bufferViews,
    accessors,
  };
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (text.length % 4)) % 4);
  const head = new TextEncoder().encode(text);
  const out = new Uint8Array(12 + 8 + head.length + 8 + length);
  const d = new DataView(out.buffer);
  d.setUint32(0, 0x46546c67, true);
  d.setUint32(4, 2, true);
  d.setUint32(8, out.length, true);
  d.setUint32(12, head.length, true);
  d.setUint32(16, 0x4e4f534a, true);
  out.set(head, 20);
  let o = 20 + head.length;
  d.setUint32(o, length, true);
  d.setUint32(o + 4, 0x004e4942, true);
  o += 8;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
