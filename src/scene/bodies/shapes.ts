import {
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  BufferAttribute,
  Float32BufferAttribute,
} from "three";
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

/**
 * T-188 (VN-EXT-023): the shape unindexed, each corner with the equirectangular u, v of its planetocentric longitude
 * and latitude (u = 0.5 + lon / 360, lon = atan2(-z, x) in the mesh axes; v = 0.5 + lat / 180), the projection the
 * sphere's maps use, so a body with both a shape and a map wears the map on the shape. A triangle across the 180
 * degree seam has its small u values raised by 1 (the map repeats in u, materials.ts); a corner at a pole, where
 * longitude is undefined, takes the middle of its triangle's other two.
 */
export function withLonLatUv(g: BufferGeometry): BufferGeometry {
  const pos = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const index = g.getIndex();
  const n = index ? index.count : pos.count;
  const p = new Float32Array(3 * n);
  const q = new Float32Array(3 * n);
  const uv = new Float32Array(2 * n);
  for (let c = 0; c < n; c++) {
    const i = index ? index.getX(c) : c;
    p.set([pos.getX(i), pos.getY(i), pos.getZ(i)], 3 * c);
    if (nrm) q.set([nrm.getX(i), nrm.getY(i), nrm.getZ(i)], 3 * c);
  }
  const u = [0, 0, 0];
  const pole = [false, false, false];
  for (let t = 0; t < n; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = [p[3 * (t + k)]!, p[3 * (t + k) + 1]!, p[3 * (t + k) + 2]!];
      const r = Math.hypot(x, y, z);
      const h = Math.hypot(x, z);
      pole[k] = h <= 1e-9 * r;
      u[k] = pole[k] ? 0 : 0.5 + Math.atan2(-z, x) / (2 * Math.PI);
      uv[2 * (t + k) + 1] = r > 0 ? 0.5 + Math.asin(Math.max(-1, Math.min(1, y / r))) / Math.PI : 0.5;
    }
    const known = [0, 1, 2].filter((k) => !pole[k]);
    const lo = Math.min(...known.map((k) => u[k]!));
    const hi = Math.max(...known.map((k) => u[k]!));
    if (hi - lo > 0.5) for (const k of known) if (u[k]! < 0.5) u[k]! += 1;
    const mid = known.length ? (Math.min(...known.map((k) => u[k]!)) + Math.max(...known.map((k) => u[k]!))) / 2 : 0.5;
    for (let k = 0; k < 3; k++) uv[2 * (t + k)] = pole[k] ? mid : u[k]!;
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(p, 3));
  if (nrm) out.setAttribute("normal", new Float32BufferAttribute(q, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  out.userData.km = g.userData.km;
  out.computeBoundingSphere();
  return out;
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

  /** `mapped`: bodies that also wear a map, whose shapes get texture coordinates (T-188). */
  constructor(
    private readonly onChange: () => void,
    private readonly mapped: (id: number) => boolean = () => false,
  ) {}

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
          const g = shapeGeometry(buf);
          slot.geometry = this.mapped(id) ? withLonLatUv(g) : g;
          if (slot.geometry !== g) g.dispose();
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
