import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferGeometry,
  Color,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  RepeatWrapping,
  SphereGeometry,
} from "three";
import { CATALOG_BY_ID } from "../../app/catalog";
import { useView, viewStore } from "../../app/store/view";
import { QUALITY } from "../../core/quality";
import { pixelRadius } from "../../core/labels/declutter";
import { landingById } from "../../core/landings";
import { moonOrbitKm, moonParent, moonShown } from "../../core/moons";
import { pushKm } from "../../core/scale/mapping";
import type { ViewState } from "../../app/store/view";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import type { BodyFrame } from "./Bodies";
import { BodyTextures, radiusPx, TEXTURES, wantTexture } from "./materials";
import { bodyMeshMatrix } from "./orient";
import { BodyShapes, SHAPES } from "./shapes";
import { DRAWN_BODIES, objectIndex, SCALE_TABLE, SCENE_OBJECTS } from "./positions";

// T-114 (VN-SCN-008): the major moons and dwarf planets as plain lit spheres with true mean radii (moons enlarged in
// exaggerated scale, VN-SCL-002). One shared geometry; a sphere is drawn only once it is bigger than a pixel, so the
// many small bodies cost no draw calls until the camera is near (VN-PRF-002). T-124 (D-015): comet nuclei too, with the
// comets layer or when picked, in a dark grey (nuclei reflect about 4 percent of sunlight), at their published radius or
// the nominal COMET_RADIUS_KM. T-126 (VN-EXT-023): the large moons with a global map (data/textures.json) are turned by
// their IAU rotation model and wear the map while drawn large enough, the same way as the planets (materials.ts).

const NUCLEUS_COLOUR = "#6b6560";
const WHITE = new Color("#ffffff");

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
  const invalidate = useThree((s) => s.invalidate);
  const edge = useView((s) => QUALITY[s.quality].textureSize);
  const maps = useMemo(() => new BodyTextures(edge, () => invalidate()), [edge, invalidate]);
  useEffect(() => () => maps.dispose(), [maps]);
  const turn = useMemo(() => new Matrix4(), []);
  // T-127 (VN-EXT-024): measured shapes in place of the sphere while drawn large
  const shapes = useMemo(
    () =>
      new BodyShapes(
        () => invalidate(),
        (id) => TEXTURES.has(id),
      ),
    [invalidate],
  );
  useEffect(() => () => shapes.dispose(), [shapes]);
  const items = useMemo(() => {
    const geometry = new SphereGeometry(1, 48, 24);
    return SCENE_OBJECTS.flatMap((o, i) => {
      if (o.kind !== "moon" && o.kind !== "dwarf" && o.kind !== "asteroid" && o.kind !== "comet") return [];
      const colour = o.kind === "comet" ? NUCLEUS_COLOUR : (CATALOG_BY_ID.get(o.id)?.colour ?? "#ffffff");
      const material = new MeshLambertMaterial({ color: colour });
      const mesh = new Mesh<BufferGeometry, MeshLambertMaterial>(geometry, material);
      mesh.name = o.name;
      mesh.visible = false;
      return [
        {
          o,
          i,
          mesh,
          material,
          geometry,
          plain: material.color.clone(),
          mapped: TEXTURES.has(o.id),
          shaped: SHAPES.has(o.id),
        },
      ];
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
      // T-190: a body is drawn when it, or a landing site on it, is picked, whatever its layer
      const picked =
        st.selection === x.o.id ||
        st.target === x.o.id ||
        (st.selection !== null && landingById(st.selection)?.body === x.o.id) ||
        landingById(st.target)?.body === x.o.id;
      const layer =
        x.o.kind === "moon" ||
        (x.o.kind === "dwarf" ? st.layers.dwarfs : x.o.kind === "asteroid" ? st.layers.asteroids : st.layers.comets) ||
        picked;
      if (x.o.kind === "moon") moons += frame.ok[x.i]!;
      let on = st.layers.bodies && layer && frame.ok[x.i] === 1;
      if (on) {
        toCamera(frame.world, rig.cam, rel, 3 * x.i);
        const r = frame.radius[x.i]!;
        on = pixelRadius(r, Math.hypot(rel[0]!, rel[1]!, rel[2]!), fov, size.height) >= MIN_RADIUS_PX;
        if (on) {
          x.mesh.position.set(rel[0]!, rel[1]!, rel[2]!);
          x.mesh.scale.setScalar(r);
          if (bodyMeshMatrix(x.o.id, st.t, turn)) x.mesh.quaternion.setFromRotationMatrix(turn); // VN-SCN-009
          drawn = drawn ? `${drawn},${x.o.name}` : x.o.name;
        }
      }
      x.mesh.visible = on;
      const px =
        on && (x.mapped || x.shaped)
          ? radiusPx(frame.radius[x.i]!, Math.hypot(rel[0]!, rel[1]!, rel[2]!), (fov * 180) / Math.PI, size.height)
          : 0;
      if (x.shaped) {
        shapes.want(x.o.id, on && wantTexture(px, shapes.get(x.o.id) !== null));
        const g = on ? shapes.get(x.o.id) : null;
        x.mesh.geometry = g ?? x.geometry;
        // the shape's units are userData.km: scaled by the drawn radius over the true one (moons are enlarged in exaggerated scale)
        if (g) x.mesh.scale.setScalar((frame.radius[x.i]! / x.o.radiusKm) * (g.userData.km as number));
      }
      if (x.mapped) {
        maps.want(x.o.id, on && st.layers.textures && wantTexture(px, maps.get(x.o.id) !== null));
        const map = st.layers.textures ? maps.get(x.o.id) : null;
        // T-188: a shape's u runs past 1 across the 180-degree seam (withLonLatUv); the map repeats in u
        if (map && x.shaped && map.wrapS !== RepeatWrapping) {
          map.wrapS = RepeatWrapping;
          map.needsUpdate = true;
        }
        if (x.material.map !== map) {
          x.material.map = map;
          x.material.color.copy(map ? WHITE : x.plain);
          x.material.needsUpdate = true;
        }
      }
    }
    // For e2e specs: the moons wearing their map, and those drawn with their measured shape.
    const held = maps.held().join(",");
    if (canvas.dataset.moonMaps !== held) canvas.dataset.moonMaps = held;
    const shaped = items
      .filter((x) => x.shaped && x.mesh.visible && x.mesh.geometry !== x.geometry)
      .map((x) => x.o.id)
      .join(",");
    if (canvas.dataset.shapes !== shaped) canvas.dataset.shapes = shaped;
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
