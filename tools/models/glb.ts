// T-096: reading and writing binary glTF for the spacecraft models (tools/models/build.ts): source files with plain or
// Draco-compressed triangles (three.js's JavaScript decoder, at build time only), output files with quantized plain
// attributes (KHR_mesh_quantization) that need no decoder in the app. Pure apart from loading the decoder.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInThisContext } from "node:vm";

export interface Image {
  mime: string;
  bytes: Uint8Array;
}

/** Triangles of one source material in model space (node transforms applied). */
export interface Part {
  position: Float32Array;
  normal: Float32Array;
  /** Present where the part has a texture. */
  uv: Float32Array | null;
  /** Linear RGB per vertex, 0..1 (base colour factor times vertex colour). */
  colour: Float32Array;
  index: Uint32Array;
  /** Index into Source.images, or -1. */
  image: number;
  /** Material name in the source. */
  material: string;
  /** Left out of simplification. */
  keep?: boolean;
}

export interface Source {
  parts: Part[];
  images: Image[];
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Json = any;

const COMPONENT: Record<number, { bytes: number; read: (d: DataView, o: number) => number; max: number }> = {
  5120: { bytes: 1, read: (d, o) => d.getInt8(o), max: 127 },
  5121: { bytes: 1, read: (d, o) => d.getUint8(o), max: 255 },
  5122: { bytes: 2, read: (d, o) => d.getInt16(o, true), max: 32767 },
  5123: { bytes: 2, read: (d, o) => d.getUint16(o, true), max: 65535 },
  5125: { bytes: 4, read: (d, o) => d.getUint32(o, true), max: 1 },
  5126: { bytes: 4, read: (d, o) => d.getFloat32(o, true), max: 1 },
};
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function splitGlb(b: Uint8Array): { json: Json; bin: Uint8Array } {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (d.getUint32(0, true) !== 0x46546c67 || d.getUint32(4, true) !== 2) throw new Error("not a glTF 2.0 binary");
  let json: Json = null;
  let bin: Uint8Array = new Uint8Array(0);
  for (let o = 12; o + 8 <= b.length;) {
    const len = d.getUint32(o, true);
    const type = d.getUint32(o + 4, true);
    const chunk = b.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    o += 8 + len;
  }
  if (!json) throw new Error("no JSON chunk");
  return { json, bin };
}

/** An accessor's values as floats; normalized integers scaled to their unit range. */
function accessor(json: Json, bin: Uint8Array, i: number): { data: Float32Array; size: number } {
  const a = json.accessors[i];
  if (a.sparse) throw new Error("sparse accessors are not supported");
  const size = SIZE[a.type]!;
  const c = COMPONENT[a.componentType]!;
  const out = new Float32Array(a.count * size);
  if (a.bufferView === undefined) return { data: out, size };
  const v = json.bufferViews[a.bufferView];
  const stride = v.byteStride ?? size * c.bytes;
  const base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let k = 0; k < a.count; k++)
    for (let e = 0; e < size; e++)
      out[k * size + e] = c.read(d, base + k * stride + e * c.bytes) / (a.normalized ? c.max : 1);
  return { data: out, size };
}

let decoder: Promise<Json> | null = null;

function draco(): Promise<Json> {
  decoder ??= (async () => {
    const path = new URL("../../node_modules/three/examples/jsm/libs/draco/draco_decoder.js", import.meta.url);
    // A CommonJS file in an ES module package: wrapped by hand.
    const wrapper = runInThisContext(
      `(function(require,__dirname,process){${readFileSync(path, "utf8")}\nreturn DracoDecoderModule;})`,
    ) as (r: NodeJS.Require, dir: string, p: undefined) => () => Promise<Json>;
    const dir = fileURLToPath(new URL(".", path));
    return await wrapper(createRequire(import.meta.url), dir, undefined)();
  })();
  return decoder;
}

async function dracoPrimitive(json: Json, bin: Uint8Array, p: Json, ext: Json) {
  const m = await draco();
  const v = json.bufferViews[ext.bufferView];
  const bytes = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  const buffer = new m.DecoderBuffer();
  buffer.Init(new Int8Array(bytes), bytes.length);
  const dec = new m.Decoder();
  const mesh = new m.Mesh();
  const status = dec.DecodeBufferToMesh(buffer, mesh);
  if (!status.ok()) throw new Error(`Draco: ${status.error_msg()}`);
  const attrs: Record<string, { data: Float32Array; size: number }> = {};
  for (const [name, id] of Object.entries(ext.attributes as Record<string, number>)) {
    const at = dec.GetAttributeByUniqueId(mesh, id);
    const size = at.num_components() as number;
    const arr = new m.DracoFloat32Array();
    dec.GetAttributeFloatForAllPoints(mesh, at, arr);
    const data = new Float32Array(mesh.num_points() * size);
    for (let k = 0; k < data.length; k++) data[k] = arr.GetValue(k);
    const decl = json.accessors[p.attributes[name]];
    if (decl?.normalized) {
      const max = COMPONENT[decl.componentType]!.max;
      for (let k = 0; k < data.length; k++) data[k]! > 1 && (data[k] = data[k]! / max);
    }
    attrs[name] = { data, size };
    m.destroy(arr);
  }
  const faces = mesh.num_faces() as number;
  const index = new Uint32Array(3 * faces);
  const ia = new m.DracoInt32Array();
  for (let f = 0; f < faces; f++) {
    dec.GetFaceFromMesh(mesh, f, ia);
    for (let k = 0; k < 3; k++) index[3 * f + k] = ia.GetValue(k);
  }
  for (const o of [ia, mesh, dec, buffer]) m.destroy(o);
  return { attrs, index };
}

type Mat = number[]; // column-major 4x4

function multiply(a: Mat, b: Mat): Mat {
  const o = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[4 * c + r]! += a[4 * k + r]! * b[4 * c + k]!;
  return o;
}

export function nodeMatrix(n: Json): Mat {
  if (n.matrix) return n.matrix as Mat;
  const [x, y, z, w] = (n.rotation ?? [0, 0, 0, 1]) as number[] as [number, number, number, number];
  const s = (n.scale ?? [1, 1, 1]) as number[];
  const t = (n.translation ?? [0, 0, 0]) as number[];
  // prettier-ignore
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y),
  ];
  const m: Mat = [];
  for (let c = 0; c < 3; c++) m.push(r[3 * c]! * s[c]!, r[3 * c + 1]! * s[c]!, r[3 * c + 2]! * s[c]!, 0);
  m.push(t[0]!, t[1]!, t[2]!, 1);
  return m;
}

/** The cofactor matrix of the upper 3x3 (transforms normals, up to length) and its determinant. */
function cofactor(m: Mat): { c: number[]; det: number } {
  const [a, b, c, , d, e, f, , g, h, i] = m as [number, number, number, number, ...number[]] as number[];
  const co = [
    e! * i! - f! * h!,
    f! * g! - d! * i!,
    d! * h! - e! * g!,
    c! * h! - b! * i!,
    a! * i! - c! * g!,
    b! * g! - a! * h!,
    b! * f! - c! * e!,
    c! * d! - a! * f!,
    a! * e! - b! * d!,
  ];
  return { c: co, det: a! * co[0]! + b! * co[1]! + c! * co[2]! };
}

/** Flat normals, area weighted over the shared vertices. */
export function computeNormals(position: Float32Array, index: Uint32Array): Float32Array {
  const n = new Float32Array(position.length);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t]!, 3 * index[t + 1]!, 3 * index[t + 2]!];
    const u = [0, 1, 2].map((k) => position[b + k]! - position[a + k]!);
    const v = [0, 1, 2].map((k) => position[c + k]! - position[a + k]!);
    const x = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    for (const o of [a, b, c]) for (let k = 0; k < 3; k++) n[o + k]! += x[k]!;
  }
  return n;
}

/** Every triangle of the default scene, in model space. */
export async function readGlb(b: Uint8Array): Promise<Source> {
  const { json, bin } = splitGlb(b);
  const images: Image[] = (json.images ?? []).map((im: Json) => {
    const v = json.bufferViews[im.bufferView];
    return {
      mime: im.mimeType as string,
      bytes: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
    };
  });
  const parts: Part[] = [];
  const visit = async (ni: number, parent: Mat): Promise<void> => {
    const n = json.nodes[ni];
    const m = multiply(parent, nodeMatrix(n));
    if (n.mesh !== undefined) for (const p of json.meshes[n.mesh].primitives) await add(p, m);
    for (const c of n.children ?? []) await visit(c, m);
  };
  const add = async (p: Json, m: Mat): Promise<void> => {
    if ((p.mode ?? 4) !== 4) return;
    const mat = json.materials?.[p.material] ?? {};
    const pbr = mat.pbrMetallicRoughness ?? {};
    const f = (pbr.baseColorFactor ?? [1, 1, 1, 1]) as number[];
    // Cut out everywhere, so never drawn.
    if (mat.alphaMode === "MASK" && f[3]! < (mat.alphaCutoff ?? 0.5)) return;
    const ext = p.extensions?.KHR_draco_mesh_compression;
    let attrs: Record<string, { data: Float32Array; size: number }> = {};
    let index: Uint32Array;
    if (ext) ({ attrs, index } = await dracoPrimitive(json, bin, p, ext));
    else {
      for (const [k, a] of Object.entries(p.attributes as Record<string, number>)) attrs[k] = accessor(json, bin, a);
      index =
        p.indices === undefined
          ? Uint32Array.from({ length: attrs.POSITION!.data.length / 3 }, (_, k) => k)
          : Uint32Array.from(accessor(json, bin, p.indices).data);
    }
    const src = attrs.POSITION!.data;
    const count = src.length / 3;
    const position = new Float32Array(src.length);
    for (let k = 0; k < count; k++)
      for (let r = 0; r < 3; r++)
        position[3 * k + r] =
          m[r]! * src[3 * k]! + m[4 + r]! * src[3 * k + 1]! + m[8 + r]! * src[3 * k + 2]! + m[12 + r]!;
    const { c, det } = cofactor(m);
    if (det < 0)
      for (let t = 0; t < index.length; t += 3) [index[t + 1], index[t + 2]] = [index[t + 2]!, index[t + 1]!];
    let normal: Float32Array;
    if (attrs.NORMAL) {
      const s = attrs.NORMAL.data;
      normal = new Float32Array(s.length);
      const sign = det < 0 ? -1 : 1;
      for (let k = 0; k < count; k++) {
        const v = [0, 1, 2].map(
          (r) => sign * (c[r]! * s[3 * k]! + c[3 + r]! * s[3 * k + 1]! + c[6 + r]! * s[3 * k + 2]!),
        );
        const l = Math.hypot(...v) || 1;
        for (let r = 0; r < 3; r++) normal[3 * k + r] = v[r]! / l;
      }
    } else {
      normal = computeNormals(position, index);
      for (let k = 0; k < count; k++) {
        const l = Math.hypot(normal[3 * k]!, normal[3 * k + 1]!, normal[3 * k + 2]!) || 1;
        for (let r = 0; r < 3; r++) normal[3 * k + r]! /= l;
      }
    }
    const tex = pbr.baseColorTexture;
    let image = -1;
    let uv: Float32Array | null = null;
    if (tex) {
      const t = json.textures[tex.index];
      image = t.source ?? t.extensions?.EXT_texture_webp?.source ?? -1;
      uv = attrs[`TEXCOORD_${tex.texCoord ?? 0}`]?.data ?? null;
      const tr = tex.extensions?.KHR_texture_transform;
      if (uv && tr) {
        const [ox, oy] = tr.offset ?? [0, 0];
        const [sx, sy] = tr.scale ?? [1, 1];
        const cs = Math.cos(tr.rotation ?? 0);
        const sn = Math.sin(tr.rotation ?? 0);
        uv = uv.map((_, k) => {
          const u = uv![k - (k % 2)]! * sx;
          const v = uv![k - (k % 2) + 1]! * sy;
          return k % 2 === 0 ? ox + cs * u + sn * v : oy - sn * u + cs * v;
        });
      }
      if (!uv) image = -1;
    }
    const vc = attrs.COLOR_0;
    const colour = new Float32Array(3 * count);
    for (let k = 0; k < count; k++)
      for (let r = 0; r < 3; r++) colour[3 * k + r] = f[r]! * (vc ? vc.data[vc.size * k + r]! : 1);
    parts.push({ position, normal, uv, colour, index, image, material: mat.name ?? "" });
  };
  const identity: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const n of json.scenes[json.scene ?? 0].nodes) await visit(n, identity);
  return { parts, images };
}
