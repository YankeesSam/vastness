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
  Points,
  ShaderMaterial,
} from "three";
import { AU_KM } from "../../core/constants";
import { pixelRadius } from "../../core/labels/declutter";
import { useView, viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  BOUNDARIES,
  boundaryFade,
  boundaryLabel,
  boundaryLabelPoint,
  boundaryMesh,
  OORT_LABEL,
  OORT_SEED,
  oortCloud,
  oortFade,
  type Boundary,
} from "../../core/heliosphere";
import { QUALITY } from "../../core/quality";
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
// T-134 (VN-EXT-028): the Oort cloud's model comets (oortCloud) as one additive point cloud in the same group, as many
// as the quality tier allows (a prefix of one seeded set), fading with the cloud's edges (oortFade) and labelled as a
// model; the canvas carries data-oort with the number drawn.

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

const oortVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float size;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  #include <logdepthbuf_vertex>
}
`;

const oortFragment = /* glsl */ `
uniform float opacity;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord - 0.5;
  float a = opacity * (1.0 - smoothstep(0.2, 0.5, length(c)));
  gl_FragColor = vec4(vec3(0.7, 0.85, 1.0) * a, a);
  #include <colorspace_fragment>
}
`;

/** Comet point size, CSS px, and its peak opacity. */
const OORT_SIZE_PX = 2;
const OORT_ALPHA = 0.55;
/** Where the population's label sits: 30,000 AU out, 40 degrees south of the nose. */
const OORT_LABEL_AT: Boundary = { ...BOUNDARIES[0]!, noseAu: 30_000, tail: 1, labelDeg: -40 };

function oortPoints(n: number): Points<BufferGeometry, ShaderMaterial> {
  const ecl = oortCloud(n, OORT_SEED);
  const pos = new Float32Array(ecl.length);
  const sc = new Float64Array(3);
  for (let k = 0; k < n; k++) {
    sceneFromEcliptic(ecl.subarray(3 * k, 3 * k + 3), sc);
    pos[3 * k] = sc[0]!;
    pos[3 * k + 1] = sc[1]!;
    pos[3 * k + 2] = sc[2]!;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  const mat = new ShaderMaterial({
    vertexShader: oortVertex,
    fragmentShader: oortFragment,
    uniforms: { opacity: { value: 0 }, size: { value: OORT_SIZE_PX } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const p = new Points(g, mat);
  p.name = "oort-cloud";
  p.frustumCulled = false;
  p.visible = false;
  return p;
}

/** A shell brightest at its limb: an `upwind` attribute (cos from the nose) is needed only with `upwindOnly`. */
export function limbMaterial(colour: readonly [number, number, number], upwindOnly = false): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { colour: { value: colour }, opacity: { value: 0 }, upwindOnly: { value: upwindOnly ? 1 : 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
}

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
  const mesh = new Mesh(g, limbMaterial(b.colour, b.upwindOnly));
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
  const dpr = useThree((s) => s.viewport.dpr);
  const comets = useView((s) => QUALITY[s.quality].oortComets);
  const x = useMemo(
    () => ({
      rel: new Float64Array(3),
      labels: labelPoints(),
      text: BOUNDARIES.map(boundaryLabel),
      colour: BOUNDARIES.map((b) => css(b.colour)),
      oortLabel: (() => {
        const out = new Float64Array(3);
        sceneFromEcliptic(boundaryLabelPoint(OORT_LABEL_AT, new Float64Array(3)), out);
        return out;
      })(),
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
  const oort = useMemo(() => oortPoints(comets), [comets]);
  useEffect(() => {
    group.add(oort);
    return () => {
      group.remove(oort);
      oort.geometry.dispose();
      oort.material.dispose();
    };
  }, [group, oort]);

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
    const of = on ? oortFade(dSun) : 0;
    oort.visible = of > 0;
    if (oort.visible) {
      oort.material.uniforms.opacity!.value = OORT_ALPHA * of;
      oort.material.uniforms.size!.value = OORT_SIZE_PX * dpr;
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      if (of > 0.3 && pixelRadius(OORT_LABEL_AT.noseAu * AU_KM, dSun, fov, height) > LABEL_MIN_PX)
        pushDeep(
          board,
          OORT_LABEL,
          "rgb(190, 220, 240)",
          x.rel[0]! + x.oortLabel[0]!,
          x.rel[1]! + x.oortLabel[1]!,
          x.rel[2]! + x.oortLabel[2]!,
          4,
        );
    }
    const oTag = oort.visible ? String(comets) : "";
    if ((canvas.dataset.oort ?? "") !== oTag) {
      if (oTag) canvas.dataset.oort = oTag;
      else delete canvas.dataset.oort;
    }
    const tag = drawn > 0 ? String(drawn) : "";
    if ((canvas.dataset.heliosphere ?? "") !== tag) {
      if (tag) canvas.dataset.heliosphere = tag;
      else delete canvas.dataset.heliosphere;
    }
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
