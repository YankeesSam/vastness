import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Matrix3,
  Mesh,
  PerspectiveCamera,
  ShaderMaterial,
} from "three";
import { loadHcs } from "../../app/assets/hcs";
import { useView, viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import { sceneFromEcliptic } from "../../core/frames";
import { pixelRadius } from "../../core/labels/declutter";
import { bodyToEcliptic } from "../../core/rotation";
import {
  HCS_REACH_AU,
  HCS_SPEED_AU_DAY,
  hcsStanding,
  sheetMesh,
  SUN_SPIN,
  type Hcs,
} from "../../core/spaceweather/hcs";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-288 (VN-SCN-031): the heliospheric current sheet out to the heliopause's distance. A vertex is a place on the
// Sun's neutral line and when the wind left it (src/core/spaceweather/hcs.ts sheetMesh); the shader carries it out to
// where it is at the time shown, so time runs without touching the geometry, which is rebuilt every MARGIN_DAYS of
// it. The side the field points away from the Sun on is amber, the side it points back on is blue. The mesh sits at
// Sun - camera (ADR-0004). Drawn twice after everything else: first its depth alone, then its nearest surface, half
// clear, so folds behind folds do not pile up into fog and what lies behind still shows. The canvas carries data-sheet: "measured" or "repeated" (past the maps), absent with none.

const SUN = 0;
const DAY = 86_400;
const MARGIN_DAYS = 15;
const ALPHA = 0.5;
/** The sheet is cut away nearer the camera than this part of its distance from the Sun. */
const CUT = 0.6;
const LABEL_MIN_PX = 40;
const CSS = "#ffc27a";

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float now;
uniform mat3 axes;
varying float vR;
varying vec3 vView;
void main() {
  float r = ${HCS_SPEED_AU_DAY.toExponential(8)} * (now - position.z);
  float a = position.x + ${SUN_SPIN.toExponential(8)} * position.z;
  float c = sqrt(1.0 - position.y * position.y);
  vR = r;
  vec3 p = axes * vec3(c * cos(a), c * sin(a), position.y) * max(r, 0.0) * ${AU_KM.toExponential(8)};
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float cut;
varying float vR;
varying vec3 vView;
void main() {
  // folds nearer the camera than this would wall it in: in the Sun's active years they stand far above the planets
  if (length(vView) < cut) discard;
  if (vR < 0.02 || vR > ${HCS_REACH_AU.toFixed(1)}) discard;
  #include <logdepthbuf_fragment>
  // in units of the distance: the derivatives of km at 100 AU overflow when squared on some GPUs
  float far = length(vView);
  vec3 n = normalize(cross(dFdx(vView) / far * 1000.0, dFdy(vView) / far * 1000.0));
  float facing = abs(dot(n, vView / far));
  vec3 colour = gl_FrontFacing ? vec3(1.0, 0.68, 0.36) : vec3(0.42, 0.62, 1.0);
  float a = ${ALPHA} * (1.0 - 0.6 * vR / ${HCS_REACH_AU.toFixed(1)});
  gl_FragColor = vec4(colour * (0.3 + 0.7 * facing), a);
  #include <colorspace_fragment>
}
`;

export function CurrentSheetLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const on = useView((s) => s.layers.currentsheet);
  const [maps, setMaps] = useState<Hcs | null>(null);
  useEffect(() => {
    if (!on || maps) return;
    let live = true;
    loadHcs()
      .then((m) => {
        if (!live) return;
        setMaps(m);
        invalidate();
      })
      .catch((err: unknown) => console.error("current sheet:", err));
    return () => {
      live = false;
    };
  }, [on, maps, invalidate]);

  const x = useMemo(() => {
    const mesh = new Group();
    mesh.name = "current-sheet";
    mesh.visible = false;
    const uniforms = { now: { value: 0 }, cut: { value: 0 }, axes: { value: new Matrix3() } };
    const passes = [true, false].map((depth) => {
      const m = new Mesh(
        new BufferGeometry(),
        new ShaderMaterial({
          vertexShader: vertex,
          fragmentShader: fragment,
          uniforms,
          transparent: true,
          colorWrite: !depth,
          depthWrite: depth,
          side: DoubleSide,
        }),
      );
      m.frustumCulled = false;
      m.renderOrder = depth ? 20 : 21;
      mesh.add(m);
      return m;
    });
    return {
      mesh,
      passes,
      uniforms,
      ref: NaN,
      rel: new Float64Array(3),
      axes: new Float64Array(9),
      c: new Float64Array(3),
    };
  }, []);
  useEffect(
    () => () => {
      for (const p of x.passes) {
        p.geometry.dispose();
        p.material.dispose();
      }
      x.ref = NaN;
    },
    [x],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const standing = maps && st.layers.currentsheet && frame.ok[SUN] === 1 ? hcsStanding(maps, st.t) : "before";
    const show = standing !== "before";
    x.mesh.visible = show;
    if (!show) {
      if (canvas.dataset.sheet !== undefined) delete canvas.dataset.sheet;
      return;
    }
    if (!(Math.abs(st.t - x.ref) <= MARGIN_DAYS * DAY)) {
      x.ref = st.t;
      const m = sheetMesh(maps!, st.t, MARGIN_DAYS);
      x.passes[0]!.geometry.dispose();
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(m.vertices, 3));
      g.setIndex(new BufferAttribute(m.index, 1));
      for (const p of x.passes) p.geometry = g;
      // the Sun's axes at the reference time, as scene columns
      bodyToEcliptic(10, m.ref, x.axes);
      const e = x.uniforms.axes.value.elements;
      for (let k = 0; k < 3; k++) {
        sceneFromEcliptic([x.axes[k]!, x.axes[3 + k]!, x.axes[6 + k]!], x.c);
        for (let i = 0; i < 3; i++) e[3 * k + i] = x.c[i]!;
      }
    }
    x.uniforms.now.value = (st.t - x.ref) / DAY;
    toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
    x.uniforms.cut.value = CUT * Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    x.mesh.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    if (st.layers.labels) {
      const d = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      // one label, at the rim or, from closer in, at a tenth or a hundredth of the way to it
      const au = [HCS_REACH_AU, HCS_REACH_AU / 10, HCS_REACH_AU / 60].find((r) => r * AU_KM < 0.6 * d);
      if (au !== undefined && pixelRadius(au * AU_KM, d, fov, height) > LABEL_MIN_PX)
        pushDeep(
          board,
          standing === "repeated" ? "Sun's magnetic sheet (last measured shape)" : "Sun's magnetic sheet",
          CSS,
          x.rel[0]! - 0.7 * au * AU_KM,
          x.rel[1]!,
          x.rel[2]! + 0.7 * au * AU_KM,
          7,
        );
    }
    if (canvas.dataset.sheet !== standing) canvas.dataset.sheet = standing;
  }, PRIORITY.objects);

  return <primitive object={x.mesh} />;
}
