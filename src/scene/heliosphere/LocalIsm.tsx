import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  type ShaderMaterial,
} from "three";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  BUBBLE,
  BUBBLE_LABEL,
  eclipticFromGalactic,
  LIC_CENTRE,
  LIC_LABEL,
  licRadius,
  REGIONS,
  shell,
  YOUNG_CLUSTERS,
  type ShellMesh,
} from "../../core/ism";
import { pixelRadius } from "../../core/labels/declutter";
import { PC_KM } from "../../core/sky/gaia";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { limbMaterial } from "./Heliosphere";

// T-286 (VN-SCN-030): the Local Interstellar Cloud and the Local Bubble as shells, brightest at their limbs, and the
// young star clusters about the bubble as points with their regions named (src/core/ism.ts). A shell shows once the
// camera is out past it, as the heliosphere's do. The group sits at Sun - camera in float64 (ADR-0004); vertices are
// float32 km from the Sun, a rounding far below a pixel at these distances. The canvas carries data-ism with the
// shells drawn and the clusters: "2,24".

const SUN = 0;
const LIC_RGB = [0.5, 0.85, 0.8] as const;
const BUBBLE_RGB = [0.55, 0.6, 1] as const;
const LIC_CSS = "#8fe0d4";
const BUBBLE_CSS = "#a9b2ff";
const CLUSTER_CSS = "#ff9fc2";
const LIMB_ALPHA = 0.55;
const CLUSTER_PX = 5;
/** Nothing here is labelled while it is nearer the Sun than this on screen, px. */
const LABEL_MIN_PX = 40;
/** The clusters show from here out, km from the Sun. */
const CLUSTERS_FROM_KM = 20 * PC_KM;

const e = new Float64Array(3);
const s = new Float64Array(3);

/** Galactic pc to scene km. */
function sceneKm(pc: ArrayLike<number>): Float64Array {
  sceneFromEcliptic(eclipticFromGalactic(pc, e), s);
  return s.map((x) => x * PC_KM);
}

function surface(m: ShellMesh, colour: readonly [number, number, number]): Mesh<BufferGeometry, ShaderMaterial> {
  const pos = new Float32Array(m.positions.length);
  for (let k = 0; k < pos.length; k += 3) pos.set(sceneKm(m.positions.subarray(k, k + 3)), k);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("upwind", new BufferAttribute(new Float32Array(pos.length / 3), 1));
  g.setIndex(new BufferAttribute(m.index, 1));
  g.computeVertexNormals();
  const mesh = new Mesh(g, limbMaterial(colour));
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

/** 0 inside `from`, 1 past `to` (in the logarithm), out again 100 to 300 times farther where it is a dot. */
function fade(km: number, from: number, to: number): number {
  const x = Math.log(km / from) / Math.log(to / from);
  const out = 1 - Math.log(km / (100 * to)) / Math.log(3);
  return Math.max(0, Math.min(1, x, out));
}

export function LocalIsmLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((st) => st.gl.domElement);
  const camera = useThree((st) => st.camera);
  const height = useThree((st) => st.size.height);
  const dpr = useThree((st) => st.viewport.dpr);

  const x = useMemo(() => {
    const group = new Group();
    group.name = "local-ism";
    group.visible = false;
    const cloud = surface(shell(LIC_CENTRE, licRadius, 40, 64), LIC_RGB);
    cloud.name = "local-cloud";
    const bubble = surface(
      shell(BUBBLE.centre, () => BUBBLE.radiusPc, 48, 72),
      BUBBLE_RGB,
    );
    bubble.name = "local-bubble";
    const at = new Float32Array(3 * YOUNG_CLUSTERS.length);
    YOUNG_CLUSTERS.forEach((c, i) => at.set(sceneKm(c.at), 3 * i));
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(at, 3));
    const clusters = new Points(
      g,
      new PointsMaterial({ color: CLUSTER_CSS, sizeAttenuation: false, transparent: true, depthWrite: false }),
    );
    clusters.name = "young-clusters";
    clusters.frustumCulled = false;
    clusters.renderOrder = 4;
    group.add(cloud, bubble, clusters);
    return {
      group,
      cloud,
      bubble,
      clusters,
      rel: new Float64Array(3),
      // the labels sit on the shells, at galactic north of their centres
      cloudAt: sceneKm([LIC_CENTRE[0]!, LIC_CENTRE[1]!, LIC_CENTRE[2]! + licRadius([0, 0, 1])]),
      bubbleAt: sceneKm([BUBBLE.centre[0], BUBBLE.centre[1], BUBBLE.centre[2] + BUBBLE.radiusPc]),
      regions: REGIONS.map((r) => ({ label: r.label, at: sceneKm(r.at), km: Math.hypot(...r.at) * PC_KM })),
    };
  }, []);
  useEffect(
    () => () => {
      for (const o of [x.cloud, x.bubble, x.clusters]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [x],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.ism && frame.ok[SUN] === 1;
    x.group.visible = on;
    if (!on) {
      if (canvas.dataset.ism !== undefined) delete canvas.dataset.ism;
      return;
    }
    toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
    x.group.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    const d = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    const cloud = fade(d, 2.5 * PC_KM, 6 * PC_KM);
    const bubble = fade(d, 190 * PC_KM, 420 * PC_KM);
    x.cloud.visible = cloud > 0;
    x.cloud.material.uniforms.opacity!.value = LIMB_ALPHA * cloud;
    x.bubble.visible = bubble > 0;
    x.bubble.material.uniforms.opacity!.value = LIMB_ALPHA * bubble;
    x.clusters.visible = d > CLUSTERS_FROM_KM;
    x.clusters.material.size = CLUSTER_PX * dpr;
    if (st.layers.labels) {
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      const put = (text: string, colour: string, at: Float64Array, km: number, priority: number) => {
        if (pixelRadius(km, d, fov, height) > LABEL_MIN_PX)
          pushDeep(board, text, colour, x.rel[0]! + at[0]!, x.rel[1]! + at[1]!, x.rel[2]! + at[2]!, priority);
      };
      if (cloud > 0.3) put(LIC_LABEL, LIC_CSS, x.cloudAt, 1.5 * PC_KM, 11);
      if (bubble > 0.3) put(BUBBLE_LABEL, BUBBLE_CSS, x.bubbleAt, BUBBLE.radiusPc * PC_KM, 12);
      if (x.clusters.visible) for (const r of x.regions) put(r.label, CLUSTER_CSS, r.at, r.km, 9);
    }
    // For e2e specs.
    const tag = `${(cloud > 0 ? 1 : 0) + (bubble > 0 ? 1 : 0)},${x.clusters.visible ? YOUNG_CLUSTERS.length : 0}`;
    if (canvas.dataset.ism !== tag) canvas.dataset.ism = tag;
  }, PRIORITY.objects);

  return <primitive object={x.group} />;
}
