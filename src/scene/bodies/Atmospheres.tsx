import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Mesh, PerspectiveCamera, SphereGeometry } from "three";
import { viewStore } from "../../app/store/view";
import { ATMOSPHERES, LIMB_EXAGGERATION, SHELL_SCALE_HEIGHTS } from "../../core/atmosphere";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { limbMaterial } from "./atmosphere";
import type { BodyFrame } from "./Bodies";
import { radiusPx } from "./materials";
import { objectIndex, SCENE_OBJECTS } from "./positions";

// T-257 (VN-SCN-018): a thin glowing limb on Earth, Venus, Mars and Titan. Each is a shell a few scale heights thick
// around the drawn sphere; its shader integrates an exponential atmosphere along each ray that grazes the body, the
// scale height drawn LIMB_EXAGGERATION times its true value so the limb shows. It scales with the body (VN-SCL-002).

/** A limb is drawn once the body is at least this many pixels in radius. */
const MIN_RADIUS_PX = 3;

const SUN = objectIndex(10);

export function Atmospheres({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const items = useMemo(() => {
    const geometry = new SphereGeometry(1, 96, 48);
    return ATMOSPHERES.map((a) => {
      const i = objectIndex(a.id);
      const material = limbMaterial(a.colour);
      const mesh = new Mesh(geometry, material);
      mesh.name = `${a.name} limb`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 1;
      return { a, i, trueRadius: SCENE_OBJECTS[i]!.radiusKm, mesh, material, geometry };
    });
  }, []);
  useEffect(
    () => () => {
      items[0]?.geometry.dispose();
      for (const x of items) x.material.dispose();
    },
    [items],
  );
  const rel = useMemo(() => new Float64Array(3), []);

  useFrame(() => {
    const st = viewStore.getState();
    const fov = camera instanceof PerspectiveCamera ? camera.fov : 50;
    let drawn = "";
    for (const x of items) {
      const { i } = x;
      let on = st.layers.bodies && i >= 0 && frame.ok[i] === 1 && frame.wanted[i] === 1 && frame.ok[SUN] === 1;
      if (on) {
        toCamera(frame.world, rig.cam, rel, 3 * i);
        const r = frame.radius[i]!;
        on = radiusPx(r, Math.hypot(rel[0]!, rel[1]!, rel[2]!), fov, canvas.clientHeight || 800) >= MIN_RADIUS_PX;
        if (on) {
          const h = (r / x.trueRadius) * x.a.scaleHeightKm * LIMB_EXAGGERATION;
          const outer = r + SHELL_SCALE_HEIGHTS * h;
          x.mesh.position.set(rel[0]!, rel[1]!, rel[2]!);
          x.mesh.scale.setScalar(outer);
          const u = x.material.uniforms;
          u.limbRadius.value = r;
          u.limbScale.value = h;
          u.limbOuter.value = outer;
          const p = 3 * i;
          const s = 3 * SUN;
          u.limbSun.value
            .set(
              frame.world[s]! - frame.world[p]!,
              frame.world[s + 1]! - frame.world[p + 1]!,
              frame.world[s + 2]! - frame.world[p + 2]!,
            )
            .normalize();
          drawn = drawn ? `${drawn},${x.a.name}` : x.a.name;
        }
      }
      x.mesh.visible = on;
    }
    // For e2e specs: the limbs drawn.
    if (canvas.dataset.limbs !== drawn) canvas.dataset.limbs = drawn;
  }, PRIORITY.objects);

  return (
    <>
      {items.map((x) => (
        <primitive key={x.a.id} object={x.mesh} />
      ))}
    </>
  );
}
