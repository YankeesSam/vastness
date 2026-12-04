import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { viewStore } from "../../app/store/view";
import { EXO_HOSTS, exoHostLabel, planetsOf } from "../../core/exoplanets";
import { NEIGHBOURS, type Neighbour } from "../../core/neighbours";
import type { BodyFrame } from "../bodies/Bodies";
import type { DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { rings, show, tag } from "./Neighbours";

// T-108 (VN-EXT-014): the exoplanet hosts (src/core/exoplanets.ts) as teal rings at their places, the star field's
// hosts and the named neighbours with planets, while the exoplanets layer is on, at any camera distance (unlike the
// neighbour rings, which wait for the camera to leave the solar system). Labelled "51 Peg · 1 planet", those in view
// only and the brightest first (the deep-label board holds 64 in all; this layer runs after the others, so it takes
// only the slots they left). Picking is the markers' (Markers.tsx): the hosts are star objects. The canvas carries data-exohosts with
// the number of rings.

const RING_PX = 9;
const COLOUR = "rgb(143, 227, 208)";
/** Below the neighbour stars' labels (minus V, so from about -1.5 down). */
const priority = (s: Neighbour): number => -20 - (s.vmag ?? 10);

/** Every host, brightest first (labels go to the first LABELS). */
const HOSTS: readonly Neighbour[] = [...NEIGHBOURS.filter((s) => planetsOf(s.id)), ...EXO_HOSTS].sort(
  (a, b) => (a.vmag ?? 99) - (b.vmag ?? 99) || a.id - b.id,
);

export function ExoHosts({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const rel = useMemo(() => new Float64Array(3), []);
  const view = useMemo(() => {
    const fwd = new Vector3();
    const v = { fwd, cos: 0 };
    const inView = (x: number, y: number, z: number): boolean =>
      (x * fwd.x + y * fwd.y + z * fwd.z) / Math.hypot(x, y, z) > v.cos;
    return Object.assign(v, { inView });
  }, []);
  const hosts = useMemo(() => {
    const r = rings(HOSTS, exoHostLabel, priority, RING_PX, COLOUR, [0.56, 0.89, 0.82], dpr);
    r.points.name = "exoplanet-hosts";
    return r;
  }, [dpr]);
  useEffect(
    () => () => {
      hosts.points.geometry.dispose();
      hosts.points.material.dispose();
    },
    [hosts],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.exoplanets && frame.ok[0] === 1;
    if (on) toCamera(frame.world, rig.cam, rel, 0);
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    const aspect = camera instanceof PerspectiveCamera ? camera.aspect : 1;
    // within the cone round the view's diagonal
    const t = Math.tan(fov / 2);
    view.cos = Math.cos(Math.atan(t * Math.hypot(1, aspect)));
    camera.getWorldDirection(view.fwd);
    show(hosts, on ? 1 : 0, rel, board, 0, 0, fov, height, view.inView);
    tag(canvas, "exohosts", on ? String(HOSTS.length) : "");
  }, PRIORITY.objects);

  return <primitive object={hosts.points} />;
}
