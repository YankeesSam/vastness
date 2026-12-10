import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry, Vector3 } from "three";
import { viewStore } from "../../app/store/view";
import { pixelRadius } from "../../core/labels/declutter";
import { LY_KM, RADIO_FROM, sphereRadiusKm } from "../../core/lighttime";
import { formatUtc } from "../../core/time/scales";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-223 (VN-SCN-013): the light sphere and the radio bubble: two camera-facing rings about the Sun (Earth is a few
// light-minutes from it, nothing at these sizes), of radius c (t - date): the user's date (the store's lightFrom) and
// the first high-power television broadcast, 1936-08-01. Each is labelled at its top with its date and radius. A ring
// under RING_MIN_PX or one filling the view is not drawn. The canvas carries data-light-sphere with the radii drawn,
// light-years to 3 figures, "mine,radio" ("-" for a ring not drawn).

const RING_MIN_PX = 6;
const RING_MAX_PX = 6000;
const MINE_COLOUR = 0x8fd3ff;
const MINE_CSS = "#8fd3ff";
const RADIO_COLOUR = 0xe9a6ff;
const RADIO_CSS = "#e9a6ff";
const LABEL_PRIORITY = 2;

const LY = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });

/** "Light from 2000-01-01 · 26.9 ly". */
export const sphereLabel = (what: string, km: number): string => `${what} · ${LY.format(km / LY_KM)} ly`;

export function LightSphereLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);

  const { group, rings } = useMemo(() => {
    const group = new Group();
    group.name = "light-sphere";
    const geometry = new RingGeometry(0.994, 1, 192);
    const rings = [MINE_COLOUR, RADIO_COLOUR].map((color) => {
      const m = new Mesh(
        geometry,
        new MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false }),
      );
      m.frustumCulled = false;
      m.renderOrder = 11;
      m.visible = false;
      group.add(m);
      return m;
    });
    return { group, rings };
  }, []);
  useEffect(
    () => () => {
      rings[0]!.geometry.dispose();
      for (const r of rings) r.material.dispose();
    },
    [rings],
  );

  const s = useMemo(() => ({ rel: new Float64Array(3), up: new Vector3() }), []);

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.lightsphere && frame.ok[0] === 1;
    group.visible = on;
    if (!on) {
      if (canvas.dataset.lightSphere !== undefined) delete canvas.dataset.lightSphere;
      return;
    }
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    toCamera(frame.world, rig.cam, s.rel, 0);
    const d = Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
    s.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const spheres = [
      { from: st.lightFrom, what: `Light from ${formatUtc(st.lightFrom, 0).slice(0, 10)}`, css: MINE_CSS },
      { from: RADIO_FROM, what: "Radio bubble since 1936", css: RADIO_CSS },
    ];
    const shown: string[] = [];
    for (let i = 0; i < spheres.length; i++) {
      const { from, what, css } = spheres[i]!;
      const ring = rings[i]!;
      const R = sphereRadiusKm(st.t, from);
      const px = pixelRadius(R, d, fov, height);
      ring.visible = px >= RING_MIN_PX && px <= RING_MAX_PX;
      if (!ring.visible) {
        shown.push("-");
        continue;
      }
      ring.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
      ring.quaternion.copy(camera.quaternion);
      ring.scale.setScalar(R);
      shown.push(LY.format(R / LY_KM).replace(/,/g, ""));
      if (st.layers.labels)
        pushDeep(
          board,
          sphereLabel(what, R),
          css,
          s.rel[0]! + R * s.up.x,
          s.rel[1]! + R * s.up.y,
          s.rel[2]! + R * s.up.z,
          LABEL_PRIORITY,
        );
    }
    // For e2e specs.
    const v = shown.join(",");
    if (canvas.dataset.lightSphere !== v) canvas.dataset.lightSphere = v;
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
