import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { BufferAttribute, BufferGeometry, Color, Points, ShaderMaterial, Vector3 } from "three";
import { loadAsset } from "../../app/assets/loader";
import { useView, viewStore } from "../../app/store/view";
import { QUALITY } from "../../core/quality";
import { KEPLER_STEPS, POPULATIONS, readSmallBodies, type SmallBodies } from "../../core/smallbodies/pack";
import type { BodyFrame } from "../bodies/Bodies";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-105 (VN-EXT-010): the asteroid belt and other small bodies as one point cloud, each on its Kepler orbit (MPC
// elements, not Horizons positions) worked out in the vertex shader. The file loads the first time the layer is on;
// the quality tier sets how many are drawn (a prefix of the file, VN-PRF-003). One draw call.

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 orbit; // a (km), e, mean anomaly at the epoch, mean motion (rad per day)
attribute vec3 axisP;
attribute vec3 axisQ;
attribute vec3 tint;
uniform vec3 sun; // the Sun relative to the camera, km
uniform float days; // since the epoch
uniform float size;
varying vec3 vTint;
void main() {
  float e = orbit.y;
  float m = orbit.z + orbit.w * days;
  m -= PI2 * floor(m / PI2 + 0.5);
  float E = m + 0.85 * e * sign(m);
  for (int k = 0; k < ${KEPLER_STEPS}; k++) E -= (E - e * sin(E) - m) / (1.0 - e * cos(E));
  vec3 p = orbit.x * ((cos(E) - e) * axisP + sqrt(1.0 - e * e) * sin(E) * axisQ);
  gl_Position = projectionMatrix * viewMatrix * vec4(sun + p, 1.0);
  gl_PointSize = size;
  vTint = tint;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
varying vec3 vTint;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(vTint, 0.7);
  #include <colorspace_fragment>
}
`;

/** Marker size of one small body, CSS px. */
const SIZE_PX = 1.5;
const DAY = 86400;

function cloud(s: SmallBodies): Points<BufferGeometry, ShaderMaterial> {
  const orbit = new Float32Array(s.orbit);
  for (let k = 0; k < s.n; k++) orbit[4 * k + 3] = s.orbit[4 * k + 3]! * DAY;
  const p = new Float32Array(3 * s.n);
  const q = new Float32Array(3 * s.n);
  const tint = new Float32Array(3 * s.n);
  const colours = POPULATIONS.map((x) => new Color(x.colour));
  for (let k = 0; k < s.n; k++) {
    const o = 6 * k;
    // ecliptic to scene: (x, z, -y), frames.ts
    p[3 * k] = s.axes[o]!;
    p[3 * k + 1] = s.axes[o + 2]!;
    p[3 * k + 2] = -s.axes[o + 1]!;
    q[3 * k] = s.axes[o + 3]!;
    q[3 * k + 1] = s.axes[o + 5]!;
    q[3 * k + 2] = -s.axes[o + 4]!;
    colours[s.pop[k]!]!.toArray(tint, 3 * k);
  }
  const g = new BufferGeometry();
  // three.js counts vertices from "position": the perihelion axis serves as it
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("axisP", g.getAttribute("position"));
  g.setAttribute("axisQ", new BufferAttribute(q, 3));
  g.setAttribute("orbit", new BufferAttribute(orbit, 4));
  g.setAttribute("tint", new BufferAttribute(tint, 3));
  const m = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { sun: { value: new Vector3() }, days: { value: 0 }, size: { value: SIZE_PX } },
    transparent: true,
    depthWrite: false,
  });
  const points = new Points(g, m);
  points.name = "small-bodies";
  points.frustumCulled = false;
  return points;
}

export function SmallBodyCloud({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const on = useView((s) => s.layers.smallbodies);
  const limit = useView((s) => QUALITY[s.quality].smallBodies);
  const [set, setSet] = useState<SmallBodies | null>(null);
  useEffect(() => {
    if (!on || set) return;
    let live = true;
    loadAsset("smallbodies/mpc.bin")
      .then((buf) => {
        if (live) setSet(readSmallBodies(buf));
      })
      .catch((err: unknown) => console.error("small bodies:", err));
    return () => {
      live = false;
    };
  }, [on, set]);
  const points = useMemo(() => (set ? cloud(set) : null), [set]);
  useEffect(
    () => () => {
      points?.geometry.dispose();
      points?.material.dispose();
    },
    [points],
  );
  const rel = useMemo(() => new Float64Array(3), []);

  useFrame(() => {
    const st = viewStore.getState();
    const shown = points !== null && st.layers.smallbodies && frame.ok[0] === 1;
    if (points) {
      points.visible = shown;
      if (shown) {
        points.geometry.setDrawRange(0, Math.min(limit, set!.n));
        toCamera(frame.world, rig.cam, rel, 0);
        const u = points.material.uniforms;
        (u.sun!.value as Vector3).set(rel[0]!, rel[1]!, rel[2]!);
        u.days!.value = (st.t - set!.epoch) / DAY; // float64 on the CPU
        u.size!.value = SIZE_PX * dpr;
      }
    }
    // For e2e specs: how many are drawn.
    const n = shown ? String(Math.min(limit, set!.n)) : "0";
    if (canvas.dataset.smallBodyCount !== n) canvas.dataset.smallBodyCount = n;
  }, PRIORITY.objects);

  return points ? <primitive object={points} /> : null;
}
