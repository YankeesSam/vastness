import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  DataTexture,
  LinearFilter,
  Matrix4,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from "three";
import { spaceWeatherCache } from "../../app/assets/spaceweather";
import { viewStore } from "../../app/store/view";
import { AURORA_COLS, AURORA_ROWS, auroraAt, auroraTexels, type Aurora } from "../../core/spaceweather/aurora";
import type { BodyFrame } from "../bodies/Bodies";
import { bodyMeshMatrix } from "../bodies/orient";
import { objectIndex, SCENE_OBJECTS } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-120 (VN-EXT-018): the NOAA SWPC OVATION aurora ovals over both poles, a shell 110 km above Earth (the base of
// auroral emission) turned with Earth by its IAU rotation model (VN-SCN-009) and laid out as Earth's own map, so the
// ovals sit over the geographic places OVATION gives. Shown with the space weather layer while the time is within
// the span SWPC served (observed..forecast); added light, faint on the day side where aurora is not seen.

const SUN = 0;
const EARTH = objectIndex(399);
const EARTH_R = SCENE_OBJECTS[EARTH]!.radiusKm;
const SHELL = (EARTH_R + 110) / EARTH_R;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vN;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D map;
uniform vec3 sunDir;
varying vec2 vUv;
varying vec3 vN;
void main() {
  #include <logdepthbuf_fragment>
  vec4 c = texture2D(map, vUv);
  float night = mix(0.2, 1.0, smoothstep(0.1, -0.15, dot(normalize(vN), sunDir)));
  gl_FragColor = vec4(c.rgb * c.a * night, 1.0);
  #include <colorspace_fragment>
}
`;

export function AuroraOvals({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const texture = useMemo(() => {
    const t = new DataTexture(new Uint8Array(4 * AURORA_COLS * AURORA_ROWS), AURORA_COLS, AURORA_ROWS, RGBAFormat);
    t.colorSpace = SRGBColorSpace;
    t.magFilter = LinearFilter;
    t.minFilter = LinearFilter;
    return t;
  }, []);
  const mesh = useMemo(() => {
    const m = new Mesh(
      new SphereGeometry(EARTH_R * SHELL, 128, 64),
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { map: { value: texture }, sunDir: { value: new Vector3(1, 0, 0) } },
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    m.name = "aurora";
    m.renderOrder = 2;
    m.visible = false;
    return m;
  }, [texture]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture.dispose();
    },
    [mesh, texture],
  );
  const loaded = useRef<Aurora | null>(null);
  const s = useMemo(() => ({ rel: new Float64Array(3), sun: new Float64Array(3), turn: new Matrix4() }), []);

  useFrame(() => {
    const st = viewStore.getState();
    const a = spaceWeatherCache.current?.aurora ?? null;
    const on =
      st.layers.spaceweather &&
      st.layers.bodies &&
      frame.ok[EARTH] === 1 &&
      frame.ok[SUN] === 1 &&
      auroraAt(a, st.t) &&
      bodyMeshMatrix(399, st.t, s.turn);
    mesh.visible = on;
    const tag = on ? a!.forecast : "";
    if (canvas.dataset.aurora !== tag) canvas.dataset.aurora = tag;
    if (!on) return;
    if (loaded.current !== a) {
      auroraTexels(a!, texture.image.data as Uint8Array<ArrayBuffer>);
      texture.needsUpdate = true;
      loaded.current = a;
    }
    toCamera(frame.world, rig.cam, s.rel, 3 * EARTH);
    toCamera(frame.world, rig.cam, s.sun, 3 * SUN);
    mesh.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
    mesh.quaternion.setFromRotationMatrix(s.turn);
    mesh.scale.setScalar(frame.radius[EARTH]! / EARTH_R); // VN-SCL-002, as Earth's mesh
    mesh.material.uniforms
      .sunDir!.value.set(s.sun[0]! - s.rel[0]!, s.sun[1]! - s.rel[1]!, s.sun[2]! - s.rel[2]!)
      .normalize();
  }, PRIORITY.objects);

  return <primitive object={mesh} />;
}
