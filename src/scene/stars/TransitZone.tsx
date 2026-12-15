import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Vector3,
} from "three";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import { neighbourDistance, type Neighbour } from "../../core/neighbours";
import { transitZoneSegments, transitZoneStars } from "../../core/sky/transitzone";
import type { BodyFrame } from "../bodies/Bodies";
import type { DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { rings, show, tag } from "./Neighbours";

// T-283 (VN-SCN-027): Earth's transit zone (off by default): the band within 0.27 deg of the ecliptic from which Earth
// is seen to cross the Sun (src/core/sky/transitzone.ts), drawn on the sky round the camera like the stars, and the
// neighbour stars and exoplanet hosts inside it ringed and labelled. The canvas carries data-transitzone with the
// number of stars marked while the layer is on.

const SKY_RADIUS_KM = 0.9e11;
const COLOUR = "rgb(120, 230, 160)";
const RING_PX = 12;

const INSIDE = transitZoneStars();
const label = (s: Neighbour): string => {
  const n = INSIDE.find((i) => i.star.id === s.id)?.planets ?? 0;
  return `${s.name} · sees Earth transit · ${neighbourDistance(s)}${n ? ` · ${n} planet${n > 1 ? "s" : ""}` : ""}`;
};

function band(): LineSegments<BufferGeometry, LineBasicMaterial> {
  const seg = transitZoneSegments();
  const pos = new Float32Array(seg.length);
  const sc = new Float64Array(3);
  for (let i = 0; i < seg.length; i += 3) {
    sceneFromEcliptic(seg.subarray(i, i + 3), sc);
    for (let a = 0; a < 3; a++) pos[i + a] = sc[a]! * SKY_RADIUS_KM;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  // in the opaque pass (like the stars, renderOrder -9) so the bodies cover it; added light
  const m = new LineBasicMaterial({
    color: 0x78e6a0,
    transparent: false,
    blending: AdditiveBlending,
    opacity: 0.6,
    depthTest: false,
    depthWrite: false,
  });
  const l = new LineSegments(g, m);
  l.name = "transit-zone";
  l.frustumCulled = false;
  l.renderOrder = -9;
  return l;
}

export function TransitZone({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const rel = useMemo(() => new Float64Array(3), []);
  const edges = useMemo(band, []);
  const marks = useMemo(() => {
    const r = rings(
      INSIDE.map((i) => i.star),
      label,
      () => -10,
      RING_PX,
      COLOUR,
      [0.47, 0.9, 0.63],
      dpr,
    );
    r.points.name = "transit-zone-stars";
    return r;
  }, [dpr]);
  const view = useMemo(() => {
    const fwd = new Vector3();
    const v = { fwd, cos: 0 };
    const inView = (x: number, y: number, z: number): boolean =>
      (x * fwd.x + y * fwd.y + z * fwd.z) / Math.hypot(x, y, z) > v.cos;
    return Object.assign(v, { inView });
  }, []);
  useEffect(
    () => () => {
      for (const o of [edges, marks.points]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [edges, marks],
  );

  useFrame(() => {
    const on = viewStore.getState().layers.transitzone && frame.ok[0] === 1;
    edges.visible = on;
    if (on) toCamera(frame.world, rig.cam, rel, 0);
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    const aspect = camera instanceof PerspectiveCamera ? camera.aspect : 1;
    view.cos = Math.cos(Math.atan(Math.tan(fov / 2) * Math.hypot(1, aspect)));
    camera.getWorldDirection(view.fwd);
    show(marks, on ? 1 : 0, rel, board, 0, 0, fov, height, view.inView);
    tag(canvas, "transitzone", on ? String(INSIDE.length) : "");
  }, PRIORITY.objects);

  return (
    <>
      <primitive object={edges} />
      <primitive object={marks.points} />
    </>
  );
}
