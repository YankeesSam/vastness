import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, NormalBlending, PerspectiveCamera, Points, ShaderMaterial } from "three";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  BLACK_HOLES,
  blackHoleLabel,
  NEIGHBOURS,
  neighbourLabel,
  neighbourPosition,
  neighbourPriority,
  neighbourRadiusKm,
  type Neighbour,
} from "../../core/neighbours";
import { sphereShown } from "./Spheres";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { cameraFade } from "./Gaia";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-130 (VN-EXT-026): the named neighbour stars (src/core/neighbours.ts) as small rings at their distances, labelled
// with them. Shown with the Gaia neighbourhood (same fade, stars layer); the ring marks the star whether or not Gaia's
// set holds it (the brightest are not in it). T-132 (VN-EXT-027): Gaia BH1, the nearest known black hole, as a
// larger violet ring, its label first where labels overlap. T-144: each point is written every frame at its own
// position minus the camera's, taken in float64 (ADR-0004; a float32 offset from the Sun is off by a million km out
// there), and a star drawn as a sphere (Spheres.tsx) loses its ring. The canvas carries data-neighbours with the
// number of stars marked and data-blackholes with the number of black holes.

const RING_PX = 11;
const COLOUR = "rgb(255, 226, 160)";
const BH_RING_PX = 16;
const BH_COLOUR = "rgb(205, 160, 255)";
/** Above every star's (minus its V magnitude). */
const BH_PRIORITY = 100;
/** A star's label is dropped when the star is nearer the Sun than this on screen (px): far out they all sit on it. */
const SUN_CLEAR_PX = 24;

const vertex = /* glsl */ `
uniform float size;
attribute float shown;
varying float vShown;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vShown = shown;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
  gl_PointSize = size;
}
`;

const fragment = /* glsl */ `
uniform float opacity;
uniform vec3 colour;
varying float vShown;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vShown * opacity * (smoothstep(0.62, 0.75, d) - smoothstep(0.85, 1.0, d));
  if (a <= 0.0) discard;
  gl_FragColor = vec4(colour, a);
  #include <colorspace_fragment>
}
`;

export interface Rings {
  points: Points<BufferGeometry, ShaderMaterial>;
  /** Scene positions from the Sun, km, float64 (for the labels). */
  at: Float64Array;
  text: string[];
  priority: number[];
  colour: string;
  /** Distance from the Sun, km. */
  r: Float64Array;
  /** Measured radius, km; NaN where there is none (never drawn as a sphere). */
  radius: Float64Array;
}

export function rings(
  list: readonly Neighbour[],
  label: (s: Neighbour) => string,
  priority: (s: Neighbour) => number,
  px: number,
  colour: string,
  rgb: readonly [number, number, number],
  pixelRatio: number,
): Rings {
  const at = new Float64Array(3 * list.length);
  const pos = new Float32Array(at.length);
  const ecl = new Float64Array(3);
  list.forEach((s, i) => {
    sceneFromEcliptic(neighbourPosition(s, ecl), at.subarray(3 * i, 3 * i + 3));
    for (let a = 0; a < 3; a++) pos[3 * i + a] = at[3 * i + a]!;
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("shown", new BufferAttribute(new Float32Array(list.length).fill(1), 1));
  const m = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { size: { value: px * pixelRatio }, opacity: { value: 0 }, colour: { value: rgb } },
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
  });
  const points = new Points(g, m);
  points.name = "neighbours";
  points.frustumCulled = false;
  points.visible = false;
  const r = new Float64Array(list.length);
  for (let i = 0; i < list.length; i++) r[i] = Math.hypot(at[3 * i]!, at[3 * i + 1]!, at[3 * i + 2]!);
  const radius = Float64Array.from(list, (s) => neighbourRadiusKm(s) ?? NaN);
  return { points, at, text: list.map(label), priority: list.map(priority), colour, r, radius };
}

/**
 * Draws the rings and pushes their labels. `pxPerKmAtSun` turns a distance from the Sun (across the line of sight) into
 * pixels; a label is pushed only for a ring at least `clearPx` from the Sun at that scale (0: always).
 */
export function show(
  r: Rings,
  fade: number,
  rel: Float64Array,
  board: DeepBoard,
  pxPerKmAtSun: number,
  clearPx: number,
  fov: number,
  height: number,
  inView?: (x: number, y: number, z: number) => boolean,
): void {
  r.points.visible = fade > 0;
  if (!r.points.visible) return;
  const pos = r.points.geometry.getAttribute("position") as BufferAttribute;
  const shown = r.points.geometry.getAttribute("shown") as BufferAttribute;
  const p = pos.array as Float32Array;
  const v = shown.array as Float32Array;
  for (let i = 0; i < r.r.length; i++) {
    const o = 3 * i;
    const x = rel[0]! + r.at[o]!;
    const y = rel[1]! + r.at[o + 1]!;
    const z = rel[2]! + r.at[o + 2]!;
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    v[i] = sphereShown(r.radius[i]!, Math.hypot(x, y, z), fov, height) ? 0 : 1;
  }
  pos.needsUpdate = true;
  shown.needsUpdate = true;
  r.points.material.uniforms.opacity!.value = 0.8 * fade;
  if (fade <= 0.3) return;
  for (let i = 0; i < r.text.length; i++) {
    if (r.r[i]! * pxPerKmAtSun < clearPx) continue;
    const o = 3 * i;
    if (inView && !inView(rel[0]! + r.at[o]!, rel[1]! + r.at[o + 1]!, rel[2]! + r.at[o + 2]!)) continue;
    pushDeep(
      board,
      r.text[i]!,
      r.colour,
      rel[0]! + r.at[o]!,
      rel[1]! + r.at[o + 1]!,
      rel[2]! + r.at[o + 2]!,
      r.priority[i]!,
    );
  }
}

export function tag(canvas: HTMLElement, key: string, value: string): void {
  if ((canvas.dataset[key] ?? "") === value) return;
  if (value) canvas.dataset[key] = value;
  else delete canvas.dataset[key];
}

export function NeighbourStars({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const rel = useMemo(() => new Float64Array(3), []);
  const stars = useMemo(
    () => rings(NEIGHBOURS, neighbourLabel, neighbourPriority, RING_PX, COLOUR, [1, 0.886, 0.627], dpr),
    [dpr],
  );
  const holes = useMemo(
    () => rings(BLACK_HOLES, blackHoleLabel, () => BH_PRIORITY, BH_RING_PX, BH_COLOUR, [0.8, 0.63, 1], dpr),
    [dpr],
  );
  useEffect(
    () => () => {
      for (const r of [stars, holes]) {
        r.points.geometry.dispose();
        r.points.material.dispose();
      }
    },
    [stars, holes],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const fade = st.layers.stars ? cameraFade(frame, rig.cam, rel) : 0;
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    const dSun = Math.hypot(rel[0]!, rel[1]!, rel[2]!);
    const pxPerKm = dSun > 0 ? height / (2 * Math.tan(fov / 2)) / dSun : 0;
    show(holes, fade, rel, board, pxPerKm, 0, fov, height);
    show(stars, fade, rel, board, pxPerKm, SUN_CLEAR_PX, fov, height);
    tag(canvas, "neighbours", fade > 0 ? String(NEIGHBOURS.length) : "");
    tag(canvas, "blackholes", fade > 0 ? String(BLACK_HOLES.length) : "");
  }, PRIORITY.objects);

  return (
    <>
      <primitive object={stars.points} />
      <primitive object={holes.points} />
    </>
  );
}
