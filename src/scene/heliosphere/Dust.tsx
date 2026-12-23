import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  AdditiveBlending,
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  PerspectiveCamera,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { viewStore } from "../../app/store/view";
import { AU_KM } from "../../core/constants";
import {
  CLOUD,
  CLOUD_LABEL,
  EARTH_RING,
  EARTH_RING_LABEL,
  EARTH_TRAIL,
  EARTH_TRAIL_LABEL,
  VENUS_RING,
  VENUS_RING_LABEL,
} from "../../core/dust";
import { sceneFromEcliptic } from "../../core/frames";
import { pixelRadius } from "../../core/labels/declutter";
import { earthDirection } from "../../core/spaceweather/sunimage";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-289 (VN-SCN-032): the zodiacal cloud as the sunlight it scatters: for each pixel the Kelsall density over the
// square of the distance from the Sun, summed along the line of sight inside the model's 5.2 AU (equal steps of angle
// about the Sun, which follow the 1/r^2 light), so it is a lens seen from outside and the zodiacal light seen from
// Earth. Scattering is taken as the same in all directions. The brightness is compressed to stay faint. Earth's and
// Venus' rings are bands in their own planes, shaded by the density across them; they add 16% and 10% to the cloud,
// which could not be seen against it, so they are drawn stronger than they are (the guide says so). Earth's has the
// clump that trails it and turns with it. All in one group at Sun - camera (ADR-0004), in AU scaled to km. The canvas
// carries data-dust.

const SUN = 0;
const STEPS = 28;
const CLOUD_GAIN = 0.13;
const RING_ALPHA = 0.3;
const LABEL_MIN_PX = 40;
const CLOUD_CSS = "#e8cfa0";
const EARTH_CSS = "#9fc4ff";
const VENUS_CSS = "#ffd58a";

const f = (x: number): string => x.toExponential(8);

const cloudVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const cloudFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 eye;
uniform vec3 normal0;
uniform vec3 centre;
varying vec3 vP;
float density(vec3 p) {
  vec3 q = p - centre;
  float r = length(q);
  float zeta = abs(dot(normal0, q)) / r;
  float g = zeta < ${f(CLOUD.mu)} ? zeta * zeta / ${f(2 * CLOUD.mu)} : zeta - ${f(CLOUD.mu / 2)};
  return pow(r, ${f(-CLOUD.alpha)}) * exp(-${f(CLOUD.beta)} * pow(g, ${f(CLOUD.gamma)}));
}
void main() {
  #include <logdepthbuf_fragment>
  // from the camera (or where the ray enters the sphere) to this point on its far side
  vec3 dir = normalize(vP - eye);
  float along = -dot(eye, dir);
  float d = max(length(eye + along * dir), 0.02);
  float far = length(vP - eye) - along;
  float near = max(-along, -far);
  float a = atan(near, d);
  float b = atan(far, d);
  float da = (b - a) / float(${STEPS});
  float sum = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    float s = d * tan(a + (float(i) + 0.5) * da);
    sum += density(eye + (along + s) * dir);
  }
  float light = sum * da / d;
  float v = 1.0 - exp(-${f(CLOUD_GAIN)} * pow(light, 0.5));
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.7) * v, v);
  #include <colorspace_fragment>
}
`;

const ringVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vP;
varying vec3 vView;
varying vec3 vN;
void main() {
  vP = position.xy;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz / ${f(AU_KM)};
  vN = mat3(viewMatrix) * mat3(modelMatrix) * normal / ${f(AU_KM)};
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const ringFragment = (density: string) => /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 colour;
uniform vec2 earth;
varying vec2 vP;
varying vec3 vView;
varying vec3 vN;
float gauss(float x) { return exp(-x * x); }
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vP);
  ${density}
  // a flat band stands in for a thick one: it goes where that would show, near the camera and edge-on
  float far = length(vView);
  float a = ${f(RING_ALPHA)} * n * smoothstep(0.2, 0.8, far) * smoothstep(0.0, 0.12, abs(dot(vN, vView)) / far);
  gl_FragColor = vec4(colour * a, a);
  #include <colorspace_fragment>
}
`;

// the band's density over the ring's own peak
const EARTH_DENSITY = /* glsl */ `
  float turn = atan(earth.x * vP.y - earth.y * vP.x, dot(earth, vP));
  float n = gauss((r - ${f(EARTH_RING.r)}) / ${f(EARTH_RING.sigmaR)})
    + ${f(EARTH_TRAIL.n0 / EARTH_RING.n0)} * gauss((r - ${f(EARTH_TRAIL.r)}) / ${f(EARTH_TRAIL.sigmaR)})
      * gauss((degrees(turn) - ${f(EARTH_TRAIL.thetaDeg)}) / ${f(EARTH_TRAIL.sigmaThetaDeg)});
`;
const VENUS_DENSITY = /* glsl */ `
  float n = 0.8 * (1.0 - smoothstep(${f(0.35 * VENUS_RING.widthAu)}, ${f(0.65 * VENUS_RING.widthAu)}, abs(r - ${f(VENUS_RING.r)})));
`;

function band(
  inner: number,
  outer: number,
  normal: readonly number[],
  density: string,
  colour: [number, number, number],
): Mesh<RingGeometry, ShaderMaterial> {
  const mesh = new Mesh(
    new RingGeometry(inner, outer, 256, 1),
    new ShaderMaterial({
      vertexShader: ringVertex,
      fragmentShader: ringFragment(density),
      uniforms: { colour: { value: colour }, earth: { value: [1, 0] } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
    }),
  );
  // RingGeometry lies in its own XY plane: turn its Z to the plane's normal
  const n = sceneFromEcliptic(normal, new Float64Array(3));
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(n[0], n[1], n[2]));
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

const vector = (ecl: ArrayLike<number>): Vector3 => {
  const o = sceneFromEcliptic(ecl, new Float64Array(3));
  return new Vector3(o[0], o[1], o[2]);
};

export function DustLayer({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);

  const x = useMemo(() => {
    const group = new Group();
    group.name = "dust";
    group.visible = false;
    group.scale.setScalar(AU_KM);
    const cloud = new Mesh(
      new SphereGeometry(CLOUD.outerAu, 64, 32),
      new ShaderMaterial({
        vertexShader: cloudVertex,
        fragmentShader: cloudFragment,
        uniforms: {
          eye: { value: new Vector3() },
          normal0: { value: vector(CLOUD.normal) },
          centre: { value: vector(CLOUD.centre) },
        },
        transparent: true,
        depthWrite: false,
        side: BackSide,
        blending: AdditiveBlending,
      }),
    );
    cloud.name = "zodiacal-cloud";
    cloud.frustumCulled = false;
    const earth = band(0.8, 1.4, EARTH_RING.normal, EARTH_DENSITY, [0.5, 0.7, 1]);
    const venus = band(0.66, 0.79, VENUS_RING.normal, VENUS_DENSITY, [1, 0.78, 0.45]);
    group.add(cloud, earth, venus);
    return { group, cloud, earth, venus, rel: new Float64Array(3), dir: new Float64Array(3), v: new Vector3() };
  }, []);
  useEffect(
    () => () => {
      for (const m of [x.cloud, x.earth, x.venus]) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    [x],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.dust && frame.ok[SUN] === 1;
    x.group.visible = on;
    if (!on) {
      if (canvas.dataset.dust !== undefined) delete canvas.dataset.dust;
      return;
    }
    toCamera(frame.world, rig.cam, x.rel, 3 * SUN);
    x.group.position.set(x.rel[0]!, x.rel[1]!, x.rel[2]!);
    (x.cloud.material.uniforms.eye!.value as Vector3).set(-x.rel[0]! / AU_KM, -x.rel[1]! / AU_KM, -x.rel[2]! / AU_KM);
    // Earth's direction in the ring's own plane
    earthDirection(st.t, x.dir);
    const lon = Math.atan2(x.dir[1]!, x.dir[0]!);
    sceneFromEcliptic(x.dir, x.dir);
    x.v.set(x.dir[0]!, x.dir[1]!, x.dir[2]!).applyQuaternion(x.earth.quaternion.clone().invert());
    x.earth.material.uniforms.earth!.value = [x.v.x, x.v.y];
    if (st.layers.labels) {
      const d = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      const put = (text: string, colour: string, au: number, a: number, priority: number) => {
        if (pixelRadius(au * AU_KM, d, fov, height) < LABEL_MIN_PX) return;
        const r = au * AU_KM;
        // ecliptic (cos, sin, 0) in scene axes is (cos, 0, -sin)
        pushDeep(board, text, colour, x.rel[0]! + r * Math.cos(a), x.rel[1]!, x.rel[2]! - r * Math.sin(a), priority);
      };
      put(EARTH_RING_LABEL, EARTH_CSS, EARTH_RING.r, lon + 2.4, 5);
      put(EARTH_TRAIL_LABEL, EARTH_CSS, EARTH_TRAIL.r, lon + (EARTH_TRAIL.thetaDeg * Math.PI) / 180, 4);
      put(VENUS_RING_LABEL, VENUS_CSS, VENUS_RING.r, lon - 2.2, 5);
      put(CLOUD_LABEL, CLOUD_CSS, 2.2, lon + 1.5, 6);
    }
    // For e2e specs.
    if (canvas.dataset.dust !== "1") canvas.dataset.dust = "1";
  }, PRIORITY.objects);

  return <primitive object={x.group} />;
}
