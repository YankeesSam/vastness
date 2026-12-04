import { BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, BufferAttribute } from "three";
import shapes from "../../../data/shapes.json";
import { loadAsset } from "../../app/assets/loader";
import { readModel } from "../spacecraft/glb";

// T-127 (VN-EXT-024): measured shapes of irregular moons (data/shapes.json, public/shapes), in place of the sphere
// while the body is drawn large: loaded at LOAD_PX like a surface map and let go below RELEASE_PX (materials.ts). The
// geometry is about the body's centre (km = userData.km per unit), y up along its pole, x through its prime meridian (orient.ts's axes).

/** Horizons IDs with a shape. */
export const SHAPES: ReadonlyMap<number, string> = new Map(
  Object.entries(shapes.bodies).map(([id, e]) => [Number(id), `shapes/${e.file}`]),
);

/**
 * A shape's geometry from the glTF tools/shapes writes, positions in -1..1 (normalized 16-bit, which cannot hold km):
 * userData.km is the length in km of one unit.
 */
export function shapeGeometry(buf: ArrayBuffer): BufferGeometry {
  const m = readModel(buf);
  const p = m.primitives[0]!;
  const g = new BufferGeometry();
  g.setAttribute("position", new InterleavedBufferAttribute(new InterleavedBuffer(p.position, 4), 3, 0, true));
  g.setAttribute("normal", new InterleavedBufferAttribute(new InterleavedBuffer(p.normal, 4), 3, 0, true));
  g.setIndex(new BufferAttribute(p.index, 1));
  g.userData.km = m.scaleM / 1000;
  g.computeBoundingSphere();
  return g;
}

interface Slot {
  geometry: BufferGeometry | null;
  loading: boolean;
  wanted: boolean;
  failed: boolean;
}

/** Loads and releases shapes on demand; `onChange` runs when one arrives. */
export class BodyShapes {
  private readonly slots = new Map<number, Slot>();

  constructor(private readonly onChange: () => void) {}

  get(id: number): BufferGeometry | null {
    return this.slots.get(id)?.geometry ?? null;
  }

  want(id: number, on: boolean): void {
    const path = SHAPES.get(id);
    if (!path) return;
    let s = this.slots.get(id);
    if (!s) {
      if (!on) return;
      this.slots.set(id, (s = { geometry: null, loading: false, wanted: false, failed: false }));
    }
    s.wanted = on;
    if (on && !s.geometry && !s.loading && !s.failed) {
      s.loading = true;
      const slot = s;
      loadAsset(path)
        .then((buf) => {
          slot.loading = false;
          if (!slot.wanted) return;
          slot.geometry = shapeGeometry(buf);
          this.onChange();
        })
        .catch(() => {
          // the sphere stays; not retried this session
          slot.loading = false;
          slot.failed = true;
        });
    }
    if (!on && s.geometry) {
      s.geometry.dispose();
      s.geometry = null;
    }
  }

  dispose(): void {
    for (const s of this.slots.values()) {
      s.geometry?.dispose();
      s.geometry = null;
      s.wanted = false;
    }
    this.slots.clear();
  }
}
