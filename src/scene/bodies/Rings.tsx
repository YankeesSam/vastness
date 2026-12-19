import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { DataTexture, DoubleSide, Matrix4, Mesh, RingGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from "three";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  ADAMS_ARC_TAU,
  ADAMS_ARCS,
  adamsArcShift,
  FAINT_RINGS,
  type FaintRingSystem,
  RINGS_INNER_KM,
  RINGS_OUTER_KM,
  ringPlane,
  saturnPole,
} from "../../core/rings";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import type { BodyFrame } from "./Bodies";
import { DRAWN_BODIES } from "./positions";
import { ringLookup, SHADOW_GLSL } from "./shadow";

// VN-SCN-006: Saturn's rings, a flat annulus in Saturn's equator plane (src/core/rings.ts: radii, optical depths and
// albedos from the NSSDCA fact sheet, the pole from IAU WGCCRE 2015). A radial lookup holds tau and albedo; the
// shader turns them into opacity 1 - exp(-tau / mu) for the viewing angle and brightness from the albedo and the
// Sun's elevation over the rings (the Sun is the only light, VN-SCN-005). The rings scale with Saturn's drawn radius
// (VN-SCL-002). Saturn's shadow falls on them, and they shade Saturn (VN-SCN-010, src/scene/bodies/shadow.ts).

const SATURN = DRAWN_BODIES.findIndex((b) => b.horizonsId === 699);
const SUN = 0;
const SATURN_RADIUS_KM = DRAWN_BODIES[SATURN]!.radiusKm;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocal;
varying vec3 vView;
varying vec3 vWorld;
void main() {
  vLocal = position;
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec4 shadowSun;
uniform vec4 shadowOcc;
varying vec3 vWorld;
${SHADOW_GLSL}
uniform sampler2D lookup;
uniform vec2 span;
uniform vec3 normalView;
uniform float sunLight;
uniform vec3 color;
varying vec3 vLocal;
varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  float u = (length(vLocal.xy) - span.x) / (span.y - span.x);
  if (u < 0.0 || u > 1.0) discard;
  vec4 s = texture2D(lookup, vec2(u, 0.5));
  float tau = s.r;
  if (tau <= 0.0) discard;
  float mu = max(1e-3, abs(dot(normalize(vView), normalView)));
  float a = 1.0 - exp(-tau / mu);
  // VN-SCN-010 (D-003): Saturn's shadow on the rings
  float lit = shadowSunVisible(vWorld, shadowSun, shadowOcc);
  gl_FragColor = vec4(color * (0.4 + 1.2 * s.g) * sunLight * (0.03 + 0.97 * lit), a);
  #include <colorspace_fragment>
}
`;

export function SaturnRings({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const mesh = useMemo(() => {
    const m = new Mesh(
      new RingGeometry(RINGS_INNER_KM, RINGS_OUTER_KM, 256, 1),
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          lookup: { value: ringLookup() },
          shadowSun: { value: new Vector4(0, 0, 0, 1) },
          shadowOcc: { value: new Vector4() },
          span: { value: [RINGS_INNER_KM, RINGS_OUTER_KM] },
          normalView: { value: new Vector3(0, 0, 1) },
          sunLight: { value: 1 },
          color: { value: [0.83, 0.76, 0.62] },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    m.name = "saturn-rings";
    m.frustumCulled = false;
    m.visible = false;
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material.uniforms.lookup!.value as DataTexture).dispose();
      mesh.material.dispose();
    },
    [mesh],
  );
  const s = useMemo(
    () => ({
      rel: new Float64Array(3),
      pole: new Float64Array(3),
      poleScene: new Float64Array(3),
      normal: new Vector3(),
      z: new Vector3(0, 0, 1),
      sun: new Vector3(),
    }),
    [],
  );

  useFrame(({ camera }) => {
    const st = viewStore.getState();
    const on = SATURN >= 0 && st.layers.bodies && frame.ok[SATURN] === 1;
    mesh.visible = on;
    if (!on) return;
    toCamera(frame.world, rig.cam, s.rel, 3 * SATURN);
    mesh.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
    sceneFromEcliptic(saturnPole(st.t, s.pole), s.poleScene);
    s.normal.set(s.poleScene[0]!, s.poleScene[1]!, s.poleScene[2]!);
    mesh.quaternion.setFromUnitVectors(s.z, s.normal);
    mesh.scale.setScalar(frame.radius[SATURN]! / SATURN_RADIUS_KM);
    const u = mesh.material.uniforms;
    camera.updateMatrixWorld();
    (u.normalView!.value as Vector3).copy(s.normal).transformDirection(camera.matrixWorldInverse);
    // The lit side faces the Sun; light on the rings goes as the sine of the Sun's elevation over them, never quite 0
    // (forward scattering keeps them faintly visible at equinox).
    if (frame.ok[SUN]) {
      s.sun.set(
        frame.world[0]! - frame.world[3 * SATURN]!,
        frame.world[1]! - frame.world[3 * SATURN + 1]!,
        frame.world[2]! - frame.world[3 * SATURN + 2]!,
      );
      u.sunLight!.value = 0.15 + 0.85 * Math.sqrt(Math.abs(s.sun.normalize().dot(s.normal)));
      toCamera(frame.world, rig.cam, s.rel, 0);
      (u.shadowSun!.value as Vector4).set(s.rel[0]!, s.rel[1]!, s.rel[2]!, frame.radius[SUN]!);
      (u.shadowOcc!.value as Vector4).set(mesh.position.x, mesh.position.y, mesh.position.z, frame.radius[SATURN]!);
    }
  }, PRIORITY.objects);

  return <primitive object={mesh} />;
}

// VN-SCN-019: the faint rings of Jupiter, Uranus and Neptune (src/core/rings.ts: PDS Rings Node radii and optical
// depths, the pole and node from IAU WGCCRE 2015). One annulus per planet spans its rings; the shader finds the band
// under each pixel and takes the optical depth it presents there, its own times the fraction of the pixel it fills
// (fwidth of the radius), so a 2 km Uranian ring reads as a faint steady hairline rather than flickering. Drawn opacity
// is faint by default (faintAlpha). Neptune's Adams arcs are carried along the ring at their mean motion. Lit by the Sun as Saturn's rings.

const MAX_BANDS = 9;
const MAX_ARCS = ADAMS_ARCS.length;

const faintFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec4 bands[${MAX_BANDS}];
uniform int bandCount;
uniform vec2 arcs[${MAX_ARCS}];
uniform float arcTau;
uniform float sunLight;
uniform vec3 color;
varying vec3 vLocal;
// faintAlpha in src/core/rings.ts
float faintAlpha(float tau) {
  float x = clamp((log(max(tau, 1e-12)) / log(10.0) + 7.0) / 7.0, 0.0, 1.0);
  return 0.4 * pow(x, 1.5) + 0.015;
}
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocal.xy);
  float fw = max(fwidth(r), 1e-3);
  float lon = degrees(atan(vLocal.y, vLocal.x));
  float a = 0.0;
  for (int i = 0; i < ${MAX_BANDS}; i++) {
    if (i >= bandCount) break;
    vec4 b = bands[i];
    float over = min(r + 0.5 * fw, b.y) - max(r - 0.5 * fw, b.x);
    if (over <= 0.0) continue;
    float tau = b.z;
    if (b.w > 0.5) {
      for (int k = 0; k < ${MAX_ARCS}; k++) {
        float d = mod(lon - arcs[k].x, 360.0);
        if (d <= arcs[k].y) tau = arcTau;
      }
    }
    a = max(a, faintAlpha(tau * min(over / fw, 1.0)));
  }
  if (a <= 0.0) discard;
  gl_FragColor = vec4(color * sunLight, a);
  #include <colorspace_fragment>
}
`;

const faintVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocal;
void main() {
  vLocal = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

function faintRingMesh(sys: FaintRingSystem): Mesh<RingGeometry, ShaderMaterial> {
  const inner = sys.rings[0]!.innerKm;
  const outer = sys.rings[sys.rings.length - 1]!.outerKm;
  const pad = 0.02 * outer; // room for the hairline of a band narrower than a pixel at its edge
  const bands = Array.from({ length: MAX_BANDS }, (_, i) => {
    const r = sys.rings[i];
    return r ? new Vector4(r.innerKm, r.outerKm, r.tau, r.arcs ? 1 : 0) : new Vector4();
  });
  const m = new Mesh(
    new RingGeometry(Math.max(0, inner - pad), outer + pad, 512, 1),
    new ShaderMaterial({
      vertexShader: faintVertex,
      fragmentShader: faintFragment,
      uniforms: {
        bands: { value: bands },
        bandCount: { value: sys.rings.length },
        arcs: { value: ADAMS_ARCS.map((a) => new Vector2(a.fromDeg, a.toDeg - a.fromDeg)) },
        arcTau: { value: ADAMS_ARC_TAU },
        sunLight: { value: 1 },
        color: { value: sys.color },
      },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  m.name = `faint-rings-${sys.planet}`;
  m.frustumCulled = false;
  m.visible = false;
  return m;
}

export function FaintRings({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const systems = useMemo(
    () =>
      FAINT_RINGS.map((sys) => {
        const i = DRAWN_BODIES.findIndex((b) => b.horizonsId === sys.planet);
        return { sys, i, radiusKm: i >= 0 ? DRAWN_BODIES[i]!.radiusKm : 1, mesh: faintRingMesh(sys) };
      }),
    [],
  );
  useEffect(
    () => () => {
      for (const { mesh } of systems) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    },
    [systems],
  );
  const s = useMemo(
    () => ({
      rel: new Float64Array(3),
      pole: new Float64Array(3),
      node: new Float64Array(3),
      sc: new Float64Array(3),
      p: new Vector3(),
      n: new Vector3(),
      m: new Vector3(),
      basis: new Matrix4(),
      sun: new Vector3(),
      tag: "",
    }),
    [],
  );

  useFrame(({ gl }) => {
    const st = viewStore.getState();
    const drawn: number[] = [];
    for (const { sys, i, radiusKm, mesh } of systems) {
      const on = i >= 0 && st.layers.bodies && frame.ok[i] === 1 && ringPlane(sys.planet, st.t, s.pole, s.node);
      mesh.visible = on;
      if (!on) continue;
      drawn.push(sys.planet);
      toCamera(frame.world, rig.cam, s.rel, 3 * i);
      mesh.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
      sceneFromEcliptic(s.pole, s.sc);
      s.p.set(s.sc[0]!, s.sc[1]!, s.sc[2]!);
      sceneFromEcliptic(s.node, s.sc);
      s.n.set(s.sc[0]!, s.sc[1]!, s.sc[2]!);
      s.m.crossVectors(s.p, s.n);
      // local x on the node, local z on the pole: ring longitude is measured from the node
      mesh.quaternion.setFromRotationMatrix(s.basis.makeBasis(s.n, s.m, s.p));
      mesh.scale.setScalar(frame.radius[i]! / radiusKm);
      const u = mesh.material.uniforms;
      if (sys.planet === 899) {
        const shift = adamsArcShift(st.t);
        (u.arcs!.value as Vector2[]).forEach((v, k) => (v.x = (ADAMS_ARCS[k]!.fromDeg + shift) % 360));
      }
      if (frame.ok[SUN]) {
        s.sun.set(
          frame.world[0]! - frame.world[3 * i]!,
          frame.world[1]! - frame.world[3 * i + 1]!,
          frame.world[2]! - frame.world[3 * i + 2]!,
        );
        u.sunLight!.value = 0.15 + 0.85 * Math.sqrt(Math.abs(s.sun.normalize().dot(s.p)));
      }
    }
    const tag = drawn.join(",");
    if (tag !== s.tag) {
      s.tag = tag;
      if (tag) gl.domElement.dataset.faintRings = tag;
      else delete gl.domElement.dataset.faintRings;
    }
  }, PRIORITY.objects);

  return (
    <>
      {systems.map(({ sys, mesh }) => (
        <primitive key={sys.planet} object={mesh} />
      ))}
    </>
  );
}
