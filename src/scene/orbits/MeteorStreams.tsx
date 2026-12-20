import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial } from "three";
import { viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import { sceneFromEcliptic } from "../../core/frames";
import { SHOWERS, streamArc, streamMeet, type Shower, type StreamMeet } from "../../core/meteors";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-269 (VN-SCN-021): meteor showers. Each shower's debris stream is drawn along its parent's orbit (SBDB elements,
// src/core/meteors.ts) for STREAM_HALF_AU either side of where it passes closest to Earth's orbit, brightest there and
// fading to its ends, with a label at the meeting point giving the IMO 2026 peak and radiant. The meeting points are
// fixed in space (the stream does not move with the parent); they are found once for the year of the first frame.
// Positions are heliocentric about the Sun's drawn place, taken relative to the camera in float64 each frame before
// the float32 buffer (VN-SCN-004). The canvas carries data-meteors with the codes of the streams drawn.

const STREAM_HALF_AU = 0.35;
const SAMPLES = 97;
const LABEL_PRIORITY = 2;
const SUN = 0;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Stream colours (linear RGB, additive), and the label's CSS colour. */
const COLOUR: Readonly<Record<string, readonly [number, number, number, string]>> = {
  ETA: [0.55, 0.8, 1, "#8cccff"],
  PER: [1, 0.8, 0.45, "#ffcc73"],
  ORI: [0.75, 0.65, 1, "#bfa6ff"],
  GEM: [0.5, 1, 0.7, "#80ffb3"],
};

/** "Perseids · peak Aug 13 · radiant RA 48°, Dec +58°" */
export function showerLabel(s: Shower): string {
  const m = /^\d{4}-(\d\d)-(\d\d)/.exec(s.peakUtc)!;
  const dec = s.radiantDecDeg >= 0 ? `+${s.radiantDecDeg}` : `${s.radiantDecDeg}`;
  return `${s.name} · peak ${MONTHS[+m[1]! - 1]} ${+m[2]!} · radiant RA ${s.radiantRaDeg}°, Dec ${dec}°`;
}

interface Stream {
  shower: Shower;
  meet: StreamMeet;
  /** Heliocentric scene-frame km, 3 per sample. */
  arc: Float64Array;
  line: Line<BufferGeometry, LineBasicMaterial>;
  pos: Float32Array;
  label: string;
  colour: string;
}

export function MeteorStreams({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);

  const { group, streams } = useMemo(() => {
    const group = new Group();
    group.name = "meteor-streams";
    group.visible = false;
    const t = viewStore.getState().t;
    const ecl = new Float64Array(3 * SAMPLES);
    const sc = new Float64Array(3);
    const streams: Stream[] = SHOWERS.map((shower) => {
      const meet = streamMeet(shower, t);
      streamArc(shower, meet, STREAM_HALF_AU * AU_KM, SAMPLES, ecl);
      const arc = new Float64Array(3 * SAMPLES);
      for (let k = 0; k < SAMPLES; k++) {
        sceneFromEcliptic(ecl.subarray(3 * k, 3 * k + 3), sc);
        arc.set(sc, 3 * k);
      }
      const [r, g, b, css] = COLOUR[shower.code]!;
      const pos = new Float32Array(3 * SAMPLES);
      const colours = new Float32Array(3 * SAMPLES);
      for (let k = 0; k < SAMPLES; k++) {
        // brightest at the meeting point, fading to nothing at the ends (additive blending: black is clear)
        const u = Math.abs((2 * k) / (SAMPLES - 1) - 1);
        const f = (1 - u * u) * 0.9;
        colours[3 * k] = r * f;
        colours[3 * k + 1] = g * f;
        colours[3 * k + 2] = b * f;
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(pos, 3));
      geometry.setAttribute("color", new BufferAttribute(colours, 3));
      const line = new Line(
        geometry,
        new LineBasicMaterial({ vertexColors: true, blending: AdditiveBlending, transparent: true, depthWrite: false }),
      );
      line.name = `meteor-stream-${shower.code}`;
      line.frustumCulled = false;
      line.renderOrder = 4;
      group.add(line);
      return { shower, meet, arc, line, pos, label: showerLabel(shower), colour: css };
    });
    return { group, streams };
  }, []);
  useEffect(
    () => () => {
      for (const s of streams) {
        s.line.geometry.dispose();
        s.line.material.dispose();
      }
    },
    [streams],
  );

  const mid = (SAMPLES - 1) / 2;
  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.meteors && frame.ok[SUN] === 1;
    group.visible = on;
    let drawn = "";
    if (on) {
      const sx = frame.world[3 * SUN]! - rig.cam[0]!;
      const sy = frame.world[3 * SUN + 1]! - rig.cam[1]!;
      const sz = frame.world[3 * SUN + 2]! - rig.cam[2]!;
      for (const s of streams) {
        for (let k = 0; k < SAMPLES; k++) {
          s.pos[3 * k] = s.arc[3 * k]! + sx;
          s.pos[3 * k + 1] = s.arc[3 * k + 1]! + sy;
          s.pos[3 * k + 2] = s.arc[3 * k + 2]! + sz;
        }
        s.line.geometry.attributes.position!.needsUpdate = true;
        if (st.layers.labels)
          pushDeep(
            board,
            s.label,
            s.colour,
            s.arc[3 * mid]! + sx,
            s.arc[3 * mid + 1]! + sy,
            s.arc[3 * mid + 2]! + sz,
            LABEL_PRIORITY,
          );
        drawn = drawn ? `${drawn},${s.shower.code}` : s.shower.code;
      }
    }
    // For e2e specs.
    if (on) {
      if (canvas.dataset.meteors !== drawn) canvas.dataset.meteors = drawn;
    } else if (canvas.dataset.meteors !== undefined) delete canvas.dataset.meteors;
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
