import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from "three";
import { loadAsset } from "../../app/assets/loader";
import { readModel, type Model } from "./glb";
import type { CraftModel } from "./catalog";

// T-096 (VN-PRF-004): the published spacecraft models, loaded when one comes in range and released once out of it.

/** A loaded model: geometries of bounding radius 1 about its centre, and materials, shared by the spacecraft it is for. */
export interface LoadedModel {
  parts: { geometry: BufferGeometry; material: MeshLambertMaterial }[];
  dispose(): void;
}

/** Share of a model's colour its unlit side shows, so that it reads against the sky (the Sun is the only light). */
const FILL = 0.08;

function filled(m: MeshLambertMaterial): MeshLambertMaterial {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <aomap_fragment>",
      `#include <aomap_fragment>\nreflectedLight.indirectDiffuse += ${FILL} * diffuseColor.rgb;`,
    );
  };
  m.customProgramCacheKey = () => "spacecraft-fill";
  return m;
}

async function build(model: Model): Promise<LoadedModel> {
  const textures = await Promise.all(
    model.images.map(async (im) => {
      // glTF's texture origin is the top left: no flip, unlike three.js's own default.
      const bitmap = await createImageBitmap(new Blob([im.bytes], { type: im.mime }));
      const t = new Texture(bitmap);
      t.flipY = false;
      t.colorSpace = SRGBColorSpace;
      t.wrapS = t.wrapT = RepeatWrapping;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    }),
  );
  const parts = model.primitives.map((p) => {
    const geometry = new BufferGeometry();
    const normalized = true;
    geometry.setAttribute(
      "position",
      new InterleavedBufferAttribute(new InterleavedBuffer(p.position, 4), 3, 0, normalized),
    );
    geometry.setAttribute(
      "normal",
      new InterleavedBufferAttribute(new InterleavedBuffer(p.normal, 4), 3, 0, normalized),
    );
    geometry.setAttribute(
      "color",
      new InterleavedBufferAttribute(new InterleavedBuffer(p.colour, 4), 3, 0, normalized),
    );
    if (p.uv) geometry.setAttribute("uv", new BufferAttribute(p.uv, 2));
    geometry.setIndex(new BufferAttribute(p.index, 1));
    const map = textures[p.image] ?? null;
    return { geometry, material: filled(new MeshLambertMaterial({ map, vertexColors: true, side: DoubleSide })) };
  });
  return {
    parts,
    dispose() {
      for (const { geometry, material } of parts) {
        geometry.dispose();
        material.dispose();
      }
      for (const t of textures) {
        t.dispose();
        (t.image as ImageBitmap).close();
      }
    },
  };
}

interface Slot {
  model: LoadedModel | null;
  wanted: boolean;
  loading: boolean;
  failed: boolean;
}

export class CraftModelLoader {
  private readonly slots = new Map<string, Slot>();

  constructor(private readonly onChange: () => void) {}

  get(m: CraftModel): LoadedModel | null {
    return this.slots.get(m.key)?.model ?? null;
  }

  /** Marks every model unwanted; `want` then keeps those in range, and `sweep` releases the rest. */
  begin(): void {
    for (const s of this.slots.values()) s.wanted = false;
  }

  want(m: CraftModel): void {
    let s = this.slots.get(m.key);
    if (!s) this.slots.set(m.key, (s = { model: null, wanted: true, loading: false, failed: false }));
    s.wanted = true;
    if (!s.model && !s.loading && !s.failed) this.load(m.path, s);
  }

  /** `drop` runs before a model's memory is freed. */
  sweep(drop: (model: LoadedModel) => void): void {
    for (const s of this.slots.values())
      if (!s.wanted && s.model) {
        drop(s.model);
        s.model.dispose();
        s.model = null;
      }
  }

  private load(path: string, s: Slot): void {
    s.loading = true;
    loadAsset(path)
      .then((buf) => build(readModel(buf)))
      .then((model) => {
        s.loading = false;
        if (!s.wanted) return model.dispose();
        s.model = model;
        this.onChange();
      })
      .catch(() => {
        // The generic model stays; not retried this session.
        s.loading = false;
        s.failed = true;
      });
  }

  dispose(): void {
    this.begin();
    this.sweep(() => undefined);
  }
}

/** A group holding the loaded model's meshes. */
export function attach(group: Group, model: LoadedModel): void {
  for (const { geometry, material } of model.parts) {
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  }
}
