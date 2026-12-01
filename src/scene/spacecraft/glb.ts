// T-096: reads the binary glTF files tools/models writes (public/models): one mesh, quantized plain attributes, WebP
// textures, no decoder. Only what that writer produces is understood; anything else throws. Pure: no three.js, no DOM.

export interface ModelPrimitive {
  /** Normalized integers, 4 per vertex (the fourth is padding). */
  position: Int16Array;
  normal: Int8Array;
  colour: Uint8Array;
  uv: Float32Array | null;
  index: Uint16Array | Uint32Array;
  /** Index into Model.images, or -1. */
  image: number;
}

export interface Model {
  /** Multiplies positions (-1..1) to metres. */
  scaleM: number;
  primitives: ModelPrimitive[];
  /** Encoded images. */
  images: { mime: string; bytes: Uint8Array<ArrayBuffer> }[];
}

interface Gltf {
  nodes: { mesh: number; scale: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number; material: number }[] }[];
  materials: { pbrMetallicRoughness: { baseColorTexture?: { index: number } } }[];
  textures?: { extensions: { EXT_texture_webp: { source: number } } }[];
  images?: { bufferView: number; mimeType: string }[];
  accessors: { bufferView: number; componentType: number; count: number }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
}

export function readModel(buf: ArrayBuffer): Model {
  const d = new DataView(buf);
  if (buf.byteLength < 28 || d.getUint32(0, true) !== 0x46546c67 || d.getUint32(8, true) !== buf.byteLength)
    throw new Error("not a model file");
  const jsonLength = d.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLength))) as Gltf;
  const base = 20 + jsonLength + 8;
  const start = (view: number): number => base + g.bufferViews[view]!.byteOffset;
  const acc = (i: number | undefined, type: number) => {
    const a = i === undefined ? undefined : g.accessors[i];
    if (!a || a.componentType !== type) throw new Error("unexpected model layout");
    return { at: start(a.bufferView), n: a.count };
  };
  const primitives = g.meshes[0]!.primitives.map((p): ModelPrimitive => {
    const pos = acc(p.attributes.POSITION, 5122);
    const nor = acc(p.attributes.NORMAL, 5120);
    const col = acc(p.attributes.COLOR_0, 5121);
    const uv = p.attributes.TEXCOORD_0 === undefined ? null : acc(p.attributes.TEXCOORD_0, 5126);
    const ia = g.accessors[p.indices]!;
    const texture = g.materials[p.material]!.pbrMetallicRoughness.baseColorTexture;
    return {
      position: new Int16Array(buf, pos.at, 4 * pos.n),
      normal: new Int8Array(buf, nor.at, 4 * nor.n),
      colour: new Uint8Array(buf, col.at, 4 * col.n),
      uv: uv && new Float32Array(buf, uv.at, 2 * uv.n),
      index:
        ia.componentType === 5123
          ? new Uint16Array(buf, start(ia.bufferView), ia.count)
          : new Uint32Array(buf, acc(p.indices, 5125).at, ia.count),
      image: texture ? g.textures![texture.index]!.extensions.EXT_texture_webp.source : -1,
    };
  });
  const images = (g.images ?? []).map((im) => ({
    mime: im.mimeType,
    bytes: new Uint8Array(buf, start(im.bufferView), g.bufferViews[im.bufferView]!.byteLength),
  }));
  return { scaleM: g.nodes[0]!.scale[0]!, primitives, images };
}
