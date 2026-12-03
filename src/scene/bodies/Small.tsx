import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Mesh, MeshLambertMaterial, PerspectiveCamera, SphereGeometry } from "three";
import { CATALOG_BY_ID } from "../../app/catalog";
import { viewStore } from "../../app/store/view";
import { pixelRadius } from "../../core/labels/declutter";
import { moonOrbitKm, moonParent, moonShown } from "../../core/moons";
import { pushKm } from "../../core/scale/mapping";
import type { ViewState } from "../../app/store/view";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import type { BodyFrame } from "./Bodies";
import { DRAWN_BODIES, objectIndex, SCALE_TABLE, SCENE_OBJECTS } from "./positions";

// T-114 (VN-SCN-008): the major moons and dwarf planets as plain lit spheres with true mean radii (moons enlarged in
// exaggerated scale, VN-SCL-002). One shared geometry; a sphere is drawn only once it is bigger than a pixel, so the
// many small bodies cost no draw calls until the camera is near (VN-PRF-002). T-124 (D-015): comet nuclei too, with the
// comets layer or when picked, in a dark grey (nuclei reflect about 4 percent of sunlight), at their published radius or
// the nominal COMET_RADIUS_KM.

const NUCLEUS_COLOUR = "#6b6560";

/** A sphere smaller than this radius on screen, px, is left to its marker. */
const MIN_RADIUS_PX = 0.7;

const MOONS = SCENE_OBJECTS.flatMap((o, i) =>
  o.kind === "moon"
    ? [
        {
          i,
          id: o.id,
          parent: objectIndex(moonParent(o.id)),
          body: DRAWN_BODIES.findIndex((b) => b.horizonsId === moonParent(o.id)),
          orbitKm: moonOrbitKm(o.id),
        },
      ]
    : [],
);

/** Sets frame.wanted for the moons from the last frame's positions and the camera (see moonShown). */
export function wantMoons(frame: BodyFrame, st: ViewState, cam: Float64Array): void {
  for (const m of MOONS) {
    const picked = st.selection === m.id || st.target === m.id || st.following === m.id;
    let d = Infinity;
    let orbit = m.orbitKm;
    if (st.layers.moons && frame.ok[m.parent]) {
      const p = 3 * m.parent;
      d = Math.hypot(frame.world[p]! - cam[0]!, frame.world[p + 1]! - cam[1]!, frame.world[p + 2]! - cam[2]!);
      if (m.body >= 0) orbit += pushKm(SCALE_TABLE, m.body, frame.radius[m.body]!, orbit);
    }
    frame.wanted[m.i] = moonShown(st.layers.moons, picked, d, orbit) ? 1 : 0;
  }
}

export function SmallBodies({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const items = useMemo(() => {
    const geometry = new SphereGeometry(1, 48, 24);
    return SCENE_OBJECTS.flatMap((o, i) => {
      if (o.kind !== "moon" && o.kind !== "dwarf" && o.kind !== "comet") return [];
      const colour = o.kind === "comet" ? NUCLEUS_COLOUR : (CATALOG_BY_ID.get(o.id)?.colour ?? "#ffffff");
      const material = new MeshLambertMaterial({ color: colour });
      const mesh = new Mesh(geometry, material);
      mesh.name = o.name;
      mesh.visible = false;
      return [{ o, i, mesh, material, geometry }];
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
    const fov = ((camera instanceof PerspectiveCamera ? camera.fov : 50) * Math.PI) / 180;
    let drawn = "";
    let moons = 0;
    for (const x of items) {
      const picked = st.selection === x.o.id || st.target === x.o.id;
      const layer = x.o.kind === "moon" || (x.o.kind === "dwarf" ? st.layers.dwarfs : st.layers.comets) || picked;
      if (x.o.kind === "moon") moons += frame.ok[x.i]!;
      let on = st.layers.bodies && layer && frame.ok[x.i] === 1;
      if (on) {
        toCamera(frame.world, rig.cam, rel, 3 * x.i);
        const r = frame.radius[x.i]!;
        on = pixelRadius(r, Math.hypot(rel[0]!, rel[1]!, rel[2]!), fov, size.height) >= MIN_RADIUS_PX;
        if (on) {
          x.mesh.position.set(rel[0]!, rel[1]!, rel[2]!);
          x.mesh.scale.setScalar(r);
          drawn = drawn ? `${drawn},${x.o.name}` : x.o.name;
        }
      }
      x.mesh.visible = on;
    }
    // For e2e specs: the spheres drawn, and how many moons have a position.
    if (canvas.dataset.smallBodies !== drawn) canvas.dataset.smallBodies = drawn;
    const n = String(moons);
    if (canvas.dataset.moons !== n) canvas.dataset.moons = n;
  }, PRIORITY.objects);

  return (
    <>
      {items.map((x) => (
        <primitive key={x.o.id} object={x.mesh} />
      ))}
    </>
  );
}
