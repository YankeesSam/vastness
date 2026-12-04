import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { viewStore } from "../../app/store/view";
import { CATALOG_BY_ID } from "../../app/catalog";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex, SCENE_OBJECTS } from "../bodies/positions";
import { colourOf } from "../colours";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { attitudeAt } from "../../core/attitude/track";
import { attitude, measuredAttitude } from "./attitude";
import { CRAFT_MODELS, type Target } from "./catalog";
import { attach, CraftModelLoader, type LoadedModel } from "./loader";
import { drawnRadiusKm, modelShown } from "./model";
import { AttitudeTracks } from "./tracks";

// VN-CAT-006, T-096: within 10,000 km of the camera a spacecraft is drawn as its published model (data/models.json),
// loaded when it comes in range and turned to its conventional attitude; until it is in, and where there is none, as a
// simple generic spacecraft (a bus in the catalog colour, two solar panels, a dish) with its panels to the Sun. Both
// are sized by drawnRadiusKm and hidden beyond range (no draw call). T-106 (VN-EXT-011): where a measured attitude
// track (public/attitude, from NAIF SPICE C-kernels) covers the time, the model turns by it instead. On the canvas,
// for e2e specs: data-models lists the names drawn, data-real-models those drawn as their published model and
// data-measured those of them turned by a measured attitude. T-141 (VN-CAT-008): Earth satellites are drawn the same
// way, at their published size.

const CRAFT = SCENE_OBJECTS.map((o, i) => ({ ...o, i, model: CRAFT_MODELS.get(o.id) ?? null })).filter(
  (o) => o.kind === "spacecraft" || o.kind === "satellite", // T-141 (VN-CAT-008): Earth satellites too
);
const SUN = objectIndex(10);
const EARTH = objectIndex(399);

/** Unit model: bounding radius 1, panels in the x-y plane (facing +z), dish on -z. Group 0 bus and dish, 1 panels. */
function unitGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const bus = new BoxGeometry(0.5, 0.5, 0.6);
  const dish = new CylinderGeometry(0.4, 0.05, 0.15, 24).rotateX(Math.PI / 2).translate(0, 0, -0.38);
  const left = new BoxGeometry(0.75, 0.32, 0.02).translate(-0.65, 0, 0);
  const right = new BoxGeometry(0.75, 0.32, 0.02).translate(0.65, 0, 0);
  parts.push(mergeGeometries([bus, dish])!, mergeGeometries([left, right])!);
  const g = mergeGeometries(parts, true)!;
  for (const p of [bus, dish, left, right, ...parts]) p.dispose();
  g.computeBoundingSphere();
  return g;
}

export function SpacecraftModels({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const loader = useMemo(() => new CraftModelLoader(() => invalidate()), [invalidate]);
  useEffect(() => () => loader.dispose(), [loader]);
  const tracks = useMemo(() => new AttitudeTracks(() => invalidate()), [invalidate]);

  const { group, meshes, real, geometry, materials } = useMemo(() => {
    const geometry = unitGeometry();
    const panels = new MeshLambertMaterial({ color: "#2a3f6b" });
    const buses = CRAFT.map(
      (c) => new MeshLambertMaterial({ color: CATALOG_BY_ID.get(c.id)?.colour ?? colourOf(c.id) }),
    );
    const group = new Group();
    const meshes = CRAFT.map((c, k) => {
      const m = new Mesh(geometry, [buses[k]!, panels]);
      m.name = c.name;
      m.visible = false;
      m.frustumCulled = false;
      group.add(m);
      return m;
    });
    const real = CRAFT.map(() => {
      const g = new Group();
      g.visible = false;
      group.add(g);
      return { group: g, model: null as LoadedModel | null };
    });
    return { group, meshes, real, geometry, materials: [...buses, panels] };
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      for (const m of materials) m.dispose();
    },
    [geometry, materials],
  );

  const scratch = useMemo(() => {
    const dir = { sun: new Float64Array(3), earth: new Float64Array(3), north: Float64Array.of(0, 1, 0) };
    return {
      rel: new Float64Array(3),
      sun: new Float64Array(3),
      look: new Vector3(),
      turn: new Matrix4(),
      q: new Float64Array(4),
      dir: dir satisfies Record<Target, Float64Array>,
      shown: "",
      shownReal: "",
      shownMeasured: "",
    };
  }, []);

  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const on = viewStore.getState().layers.markers;
    const fov = (camera.fov * Math.PI) / 180;
    const sunOk = frame.ok[SUN] === 1;
    if (sunOk) toCamera(frame.world, rig.cam, scratch.sun, 3 * SUN);
    const { dir } = scratch;
    let names = "";
    let realNames = "";
    let measuredNames = "";
    const t = viewStore.getState().t;
    loader.begin();
    for (let k = 0; k < CRAFT.length; k++) {
      const c = CRAFT[k]!;
      const m = meshes[k]!;
      const r = real[k]!;
      m.visible = false;
      r.group.visible = false;
      // VN-EPH-011: no model on an illustrative orbit; the marker and its label say what it is.
      if (!on || !frame.ok[c.i] || frame.illustrative[c.i]) continue;
      toCamera(frame.world, rig.cam, scratch.rel, 3 * c.i);
      const x = scratch.rel[0]!;
      const y = scratch.rel[1]!;
      const z = scratch.rel[2]!;
      const d = Math.hypot(x, y, z);
      if (!modelShown(d)) continue;
      const radius = drawnRadiusKm(d, fov, size.height, c.radiusKm);
      names += names ? `,${c.name}` : c.name;
      if (c.model) {
        loader.want(c.model);
        const loaded = loader.get(c.model);
        if (loaded !== r.model) {
          r.group.clear();
          r.model = loaded;
          if (loaded) attach(r.group, loaded);
        }
      }
      if (c.model && r.model) {
        r.group.visible = true;
        r.group.position.set(x, y, z);
        r.group.scale.setScalar(radius);
        for (let a = 0; a < 3; a++) {
          const here = frame.world[3 * c.i + a]!;
          if (sunOk) dir.sun[a] = frame.world[3 * SUN + a]! - here;
          if (frame.ok[EARTH]) dir.earth[a] = frame.world[3 * EARTH + a]! - here;
        }
        const { primary, secondary } = c.model;
        const e = scratch.turn.elements;
        const measured = tracks.get(c.id);
        if (measured && attitudeAt(measured.track, t, scratch.q)) {
          measuredAttitude(scratch.q, measured.turn, e);
          r.group.quaternion.setFromRotationMatrix(scratch.turn);
          measuredNames += measuredNames ? `,${c.name}` : c.name;
        } else if (attitude(primary.axis, secondary.axis, dir[primary.target], dir[secondary.target], e))
          r.group.quaternion.setFromRotationMatrix(scratch.turn);
        realNames += realNames ? `,${c.name}` : c.name;
        continue;
      }
      m.visible = true;
      m.position.set(x, y, z);
      m.scale.setScalar(radius);
      if (sunOk) m.lookAt(scratch.look.set(scratch.sun[0]!, scratch.sun[1]!, scratch.sun[2]!));
    }
    loader.sweep((gone) => {
      for (const r of real)
        if (r.model === gone) {
          r.group.clear();
          r.model = null;
        }
    });
    if (names !== scratch.shown || canvas.dataset.models === undefined) {
      scratch.shown = names;
      canvas.dataset.models = names;
    }
    if (measuredNames !== scratch.shownMeasured || canvas.dataset.measured === undefined) {
      scratch.shownMeasured = measuredNames;
      canvas.dataset.measured = measuredNames;
    }
    if (realNames !== scratch.shownReal || canvas.dataset.realModels === undefined) {
      scratch.shownReal = realNames;
      canvas.dataset.realModels = realNames;
    }
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
