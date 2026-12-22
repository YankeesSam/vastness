import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Group, LineLoop, Mesh, PerspectiveCamera, type Material } from "three";
import { viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import { exoSystem, orbitLabel, type ExoSystem } from "../../core/exosystem";
import { sceneFromEcliptic } from "../../core/frames";
import { zoneLabel } from "../../core/habitable";
import { pixelRadius } from "../../core/labels/declutter";
import { neighbourById } from "../../core/neighbours";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { circle, ZONE_CSS, ZONE_RGB, zoneAnnulus } from "../heliosphere/HabitableZone";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { tag } from "./Neighbours";

// T-271 (VN-EXT-038): while the camera target is a star with known planets, its planets' orbits and habitable zone to
// scale round it, and the solar system's orbits at the same scale beside it (src/core/exosystem.ts). It follows the
// target, not the followed object, so a pan across to the comparison keeps it. Built when the target changes. The host
// and the comparison are two groups, each placed at its centre - camera in float64 (ADR-0004). The canvas carries
// data-exosystem, "TRAPPIST-1:7:zone:4" (planets, zone or none, solar orbits).

const PLANET_RGB = [0.56, 0.89, 0.82] as const;
const PLANET_CSS = "rgb(143, 227, 208)";
const SOLAR_RGB = [0.75, 0.72, 0.62] as const;
const SOLAR_CSS = "#d0c8a8";
/** An orbit, or its half of the drawing, smaller than this on screen (radius, px) is not labelled. */
const LABEL_MIN_PX = 12;
/** Below this the whole drawing is a speck: hidden. */
const DRAW_MIN_PX = 2;
/** Labels go round the orbits from this longitude, STEP apart, so close orbits' names do not stack. */
const LABEL_LON_DEG = 200;
const LABEL_STEP_DEG = 47;

interface Label {
  text: string;
  colour: string;
  /** From the group's centre, scene frame, km. */
  at: Float64Array;
  radiusKm: number;
  priority: number;
}

interface Part {
  group: Group;
  /** From the host, scene frame, km. */
  offset: Float64Array;
  radiusKm: number;
  labels: Label[];
}

interface Built {
  key: string;
  parts: Part[];
}

function rim(rAu: number, k: number): Float64Array {
  const a = ((LABEL_LON_DEG + k * LABEL_STEP_DEG) * Math.PI) / 180;
  const r = rAu * AU_KM;
  return sceneFromEcliptic([r * Math.cos(a), r * Math.sin(a), 0], new Float64Array(3));
}

function build(x: ExoSystem): Built {
  const host = new Group();
  host.name = "exosystem";
  const hostLabels: Label[] = x.orbits.map((o, k) => {
    host.add(circle(o.aAu * AU_KM, PLANET_RGB, 0.9));
    return { text: orbitLabel(o), colour: PLANET_CSS, at: rim(o.aAu, k), radiusKm: o.aAu * AU_KM, priority: 5 };
  });
  if (x.zone) {
    const z = x.zone;
    host.add(zoneAnnulus(z), circle(z.innerAu * AU_KM, ZONE_RGB, 0.6), circle(z.outerAu * AU_KM, ZONE_RGB, 0.6));
    hostLabels.push({
      text: zoneLabel(z),
      colour: ZONE_CSS,
      at: rim(z.outerAu, -1),
      radiusKm: z.outerAu * AU_KM,
      priority: 6,
    });
  }
  const solar = new Group();
  solar.name = "exosystem-comparison";
  const solarLabels: Label[] = x.compare.map((o, k) => {
    solar.add(circle(o.aAu * AU_KM, SOLAR_RGB, 0.6));
    return { text: orbitLabel(o), colour: SOLAR_CSS, at: rim(o.aAu, k), radiusKm: o.aAu * AU_KM, priority: 3 };
  });
  const widest = x.compare[x.compare.length - 1]!.aAu * AU_KM;
  solarLabels.push({
    text: "Our solar system, same scale",
    colour: SOLAR_CSS,
    at: new Float64Array(3),
    radiusKm: widest,
    priority: 4,
  });
  return {
    key: `${x.host}:${x.orbits.length}:${x.zone ? "zone" : "none"}:${x.compare.length}`,
    parts: [
      { group: host, offset: new Float64Array(3), radiusKm: x.extentAu * AU_KM, labels: hostLabels },
      {
        group: solar,
        offset: sceneFromEcliptic([x.offsetAu * AU_KM, 0, 0], new Float64Array(3)),
        radiusKm: widest,
        labels: solarLabels,
      },
    ],
  };
}

function dispose(root: Group): void {
  root.traverse((o) => {
    if (o instanceof LineLoop || o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as Material).dispose();
    }
  });
  root.clear();
}

export function ExoSystemLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const root = useMemo(() => new Group(), []);
  const now = useMemo(() => ({ id: null as number | null, built: null as Built | null }), []);
  const rel = useMemo(() => new Float64Array(3), []);
  useEffect(
    () => () => {
      dispose(root);
      now.id = null;
      now.built = null;
    },
    [root, now],
  );

  useFrame(() => {
    const st = viewStore.getState();
    if (st.target !== now.id) {
      now.id = st.target;
      dispose(root);
      const star = neighbourById(st.target);
      const system = star ? exoSystem(star) : null;
      now.built = system ? build(system) : null;
      if (now.built) for (const p of now.built.parts) root.add(p.group);
    }
    const b = now.built;
    const i = b ? objectIndex(st.target) : -1;
    root.visible = false;
    if (b && i >= 0 && frame.ok[i]) {
      toCamera(frame.world, rig.cam, rel, 3 * i);
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      for (const p of b.parts) {
        const x = rel[0]! + p.offset[0]!;
        const y = rel[1]! + p.offset[1]!;
        const z = rel[2]! + p.offset[2]!;
        const d = Math.hypot(x, y, z);
        p.group.visible = pixelRadius(p.radiusKm, d, fov, height) > DRAW_MIN_PX;
        if (!p.group.visible) continue;
        root.visible = true;
        p.group.position.set(x, y, z);
        if (!st.layers.labels) continue;
        for (const l of p.labels)
          if (pixelRadius(l.radiusKm, d, fov, height) > LABEL_MIN_PX)
            pushDeep(board, l.text, l.colour, x + l.at[0]!, y + l.at[1]!, z + l.at[2]!, l.priority);
      }
    }
    tag(canvas, "exosystem", root.visible ? b!.key : "");
  }, PRIORITY.objects);

  return <primitive object={root} />;
}
