import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  RingGeometry,
} from "three";
import { viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import { sceneFromEcliptic } from "../../core/frames";
import { frostLabel, SUN_FROST_AU, SUN_ZONE, zoneLabel, type HabitableZone } from "../../core/habitable";
import { pixelRadius } from "../../core/labels/declutter";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-270 (VN-SCN-022): the Sun's conservative habitable zone (Kopparapu et al. 2013: runaway to maximum greenhouse,
// src/core/habitable.ts) as a faint green annulus in the ecliptic, edged by two thin rings, and the frost line
// (Hayashi 1981) as a pale blue ring; each labelled on its rim at ecliptic longitude LABEL_LON_DEG. The group sits at
// Sun - camera in float64 (ADR-0004); the meshes are float32 km from the Sun (at most about 40 km of rounding at
// 2.7 AU). The canvas carries data-habitable with the drawn radii, "0.98-1.71,2.7" (AU).

const SUN = 0;
const SEGMENTS = 256;
const LABEL_LON_DEG = 225;
/** A ring smaller than this on screen (radius, px) is not labelled. */
const LABEL_MIN_PX = 40;
export const ZONE_RGB = [0.35, 0.85, 0.45] as const;
const FROST_RGB = [0.55, 0.8, 1] as const;
export const ZONE_CSS = "#66e080";
const FROST_CSS = "#8cccff";

/** A circle of radius rKm in the ecliptic, scene frame. */
export function circle(rKm: number, rgb: readonly [number, number, number], opacity: number): LineLoop {
  const pos = new Float32Array(3 * SEGMENTS);
  const sc = new Float64Array(3);
  for (let k = 0; k < SEGMENTS; k++) {
    const a = (2 * Math.PI * k) / SEGMENTS;
    sceneFromEcliptic([rKm * Math.cos(a), rKm * Math.sin(a), 0], sc);
    pos.set(sc, 3 * k);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  const line = new LineLoop(g, new LineBasicMaterial({ transparent: true, opacity, depthWrite: false }));
  line.material.color.setRGB(rgb[0], rgb[1], rgb[2]);
  line.frustumCulled = false;
  line.renderOrder = 3;
  return line;
}

/** A habitable zone as a faint annulus in the ecliptic, scene frame. */
export function zoneAnnulus(z: HabitableZone): Mesh<RingGeometry, MeshBasicMaterial> {
  // RingGeometry lies in its XY plane; the ecliptic is the scene's XZ plane (y is ecliptic north)
  const annulus = new Mesh(
    new RingGeometry(z.innerAu * AU_KM, z.outerAu * AU_KM, SEGMENTS, 1),
    new MeshBasicMaterial({ transparent: true, opacity: 0.12, side: DoubleSide, depthWrite: false }),
  );
  annulus.material.color.setRGB(ZONE_RGB[0], ZONE_RGB[1], ZONE_RGB[2]);
  annulus.rotation.x = -Math.PI / 2;
  annulus.frustumCulled = false;
  annulus.renderOrder = 2;
  annulus.name = "habitable-annulus";
  return annulus;
}

function labelPoint(rAu: number): Float64Array {
  const a = (LABEL_LON_DEG * Math.PI) / 180;
  const r = rAu * AU_KM;
  return sceneFromEcliptic([r * Math.cos(a), r * Math.sin(a), 0], new Float64Array(3));
}

export const HABITABLE_TAG = `${SUN_ZONE.innerAu.toFixed(2)}-${SUN_ZONE.outerAu.toFixed(2)},${SUN_FROST_AU.toFixed(1)}`;

export function HabitableZoneLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);

  const x = useMemo(() => {
    const group = new Group();
    group.name = "habitable-zone";
    group.visible = false;
    const annulus = zoneAnnulus(SUN_ZONE);
    const lines = [
      circle(SUN_ZONE.innerAu * AU_KM, ZONE_RGB, 0.6),
      circle(SUN_ZONE.outerAu * AU_KM, ZONE_RGB, 0.6),
      circle(SUN_FROST_AU * AU_KM, FROST_RGB, 0.7),
    ];
    lines[2]!.name = "frost-line";
    group.add(annulus, ...lines);
    return {
      group,
      annulus,
      lines,
      rel: new Float64Array(3),
      zoneAt: labelPoint((SUN_ZONE.innerAu + SUN_ZONE.outerAu) / 2),
      frostAt: labelPoint(SUN_FROST_AU),
      zoneText: zoneLabel(SUN_ZONE),
      frostText: frostLabel(SUN_FROST_AU),
    };
  }, []);
  useEffect(
    () => () => {
      x.annulus.geometry.dispose();
      x.annulus.material.dispose();
      for (const l of x.lines) {
        l.geometry.dispose();
        (l.material as LineBasicMaterial).dispose();
      }
    },
    [x],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.habitable && frame.ok[SUN] === 1;
    x.group.visible = on;
    if (on) {
      toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
      x.group.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
      if (st.layers.labels) {
        const dSun = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
        const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
        if (pixelRadius(SUN_ZONE.outerAu * AU_KM, dSun, fov, height) > LABEL_MIN_PX)
          pushDeep(
            board,
            x.zoneText,
            ZONE_CSS,
            x.rel[0]! + x.zoneAt[0]!,
            x.rel[1]! + x.zoneAt[1]!,
            x.rel[2]! + x.zoneAt[2]!,
            3,
          );
        if (pixelRadius(SUN_FROST_AU * AU_KM, dSun, fov, height) > LABEL_MIN_PX)
          pushDeep(
            board,
            x.frostText,
            FROST_CSS,
            x.rel[0]! + x.frostAt[0]!,
            x.rel[1]! + x.frostAt[1]!,
            x.rel[2]! + x.frostAt[2]!,
            3,
          );
      }
    }
    // For e2e specs.
    if (on) {
      if (canvas.dataset.habitable !== HABITABLE_TAG) canvas.dataset.habitable = HABITABLE_TAG;
    } else if (canvas.dataset.habitable !== undefined) delete canvas.dataset.habitable;
  }, PRIORITY.objects);

  return <primitive object={x.group} />;
}
