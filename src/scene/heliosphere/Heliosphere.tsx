import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
} from "three";
import { AU_KM } from "../../core/constants";
import { pixelRadius } from "../../core/labels/declutter";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  BOUNDARIES,
  boundaryFade,
  boundaryLabel,
  boundaryLabelPoint,
  boundaryMesh,
  type Boundary,
} from "../../core/heliosphere";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-129 (VN-EXT-025): the termination shock, heliopause, bow wave and the Oort cloud's edges as faint shells about
// the Sun (src/core/heliosphere.ts). Each is drawn brightest at its limb (where the line of sight runs along the
// shell), so seen from outside it reads as a ring at its size; the bow wave only on its upwind side. A shell shows
// once the camera is out past it (boundaryFade) and is labelled on its rim (boundaryLabelPoint). The group sits at Sun - camera in
// float64 (ADR-0004); the mesh is float32 km from the Sun (about 1e5 km of rounding at the Oort cloud's edge: far
// below a pixel when it is shown). The canvas carries data-heliosphere with the number of shells drawn.

const SUN = 0;
const RINGS = 48;
const SEGMENTS = 64;
/** A shell smaller than this on screen (radius, px) is not labelled. */
const LABEL_MIN_PX = 30;
/** Opacity at the limb. */
const LIMB_ALPHA = 0.45;

const vertex = /* glsl */ `
attribute float upwind;
varying float vUp;
varying vec3 vN;
varying vec3 vV;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vUp = upwind;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
uniform vec3 colour;
uniform float opacity;
uniform float upwindOnly;
varying float vUp;
varying vec3 vN;
varying vec3 vV;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float limb = pow(1.0 - facing, 3.0);
  float a = opacity * (0.04 + limb);
  if (upwindOnly > 0.5) a *= smoothstep(-0.2, 0.6, vUp);
  gl_FragColor = vec4(colour * a, a);
  #include <colorspace_fragment>
}
`;

function shellMesh(b: Boundary): Mesh<BufferGeometry, ShaderMaterial> {
  const m = boundaryMesh(b, RINGS, SEGMENTS);
  const pos = new Float32Array(m.positions.length);
  const sc = new Float64Array(3);
  for (let k = 0; k < m.upwind.length; k++) {
    sceneFromEcliptic(m.positions.subarray(3 * k, 3 * k + 3), sc);
    pos[3 * k] = sc[0]!;
    pos[3 * k + 1] = sc[1]!;
    pos[3 * k + 2] = sc[2]!;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("upwind", new BufferAttribute(m.upwind, 1));
  g.setIndex(new BufferAttribute(m.index, 1));
  g.computeVertexNormals();
  const mat = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      colour: { value: b.colour },
      opacity: { value: 0 },
      upwindOnly: { value: b.upwindOnly ? 1 : 0 },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  const mesh = new Mesh(g, mat);
  mesh.name = `boundary-${b.id}`;
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

/** Each shell's label point (boundaryLabelPoint), scene frame, km from the Sun. */
function labelPoints(): Float64Array {
  const out = new Float64Array(3 * BOUNDARIES.length);
  const ecl = new Float64Array(3);
  BOUNDARIES.forEach((b, i) => sceneFromEcliptic(boundaryLabelPoint(b, ecl), out.subarray(3 * i, 3 * i + 3)));
  return out;
}

function css(c: readonly [number, number, number]): string {
  return `rgb(${c.map((v) => Math.round(255 * Math.min(1, v + 0.2))).join(", ")})`;
}

export function HeliosphereLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const x = useMemo(
    () => ({
      rel: new Float64Array(3),
      labels: labelPoints(),
      text: BOUNDARIES.map(boundaryLabel),
      colour: BOUNDARIES.map((b) => css(b.colour)),
    }),
    [],
  );
  const { group, meshes } = useMemo(() => {
    const group = new Group();
    group.name = "heliosphere";
    const meshes = BOUNDARIES.map(shellMesh);
    for (const m of meshes) group.add(m);
    return { group, meshes };
  }, []);
  useEffect(
    () => () => {
      for (const m of meshes) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    [meshes],
  );

  useFrame(() => {
    const st = viewStore.getState();
    let drawn = 0;
    const on = st.layers.heliosphere && frame.ok[SUN] === 1;
    let dSun = 0;
    if (on) {
      toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
      dSun = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
      group.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    }
    BOUNDARIES.forEach((b, i) => {
      const fade = on ? boundaryFade(b, dSun) : 0;
      const m = meshes[i]!;
      m.visible = fade > 0;
      if (!m.visible) return;
      m.material.uniforms.opacity!.value = LIMB_ALPHA * fade;
      drawn++;
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      if (fade > 0.3 && pixelRadius(b.noseAu * AU_KM, dSun, fov, height) > LABEL_MIN_PX) {
        const o = 3 * i;
        pushDeep(
          board,
          x.text[i]!,
          x.colour[i]!,
          x.rel[0]! + x.labels[o]!,
          x.rel[1]! + x.labels[o + 1]!,
          x.rel[2]! + x.labels[o + 2]!,
          10 - i,
        );
      }
    });
    const tag = drawn > 0 ? String(drawn) : "";
    if ((canvas.dataset.heliosphere ?? "") !== tag) {
      if (tag) canvas.dataset.heliosphere = tag;
      else delete canvas.dataset.heliosphere;
    }
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
