import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { spaceWeatherCache } from "../../app/assets/spaceweather";
import { viewStore } from "../../app/store/view";
import {
  beltOutline,
  bowShockProfile,
  dipoleAxis,
  JUPITER_STANDOFF,
  jupiterMagnetopauseProfile,
  magnetopauseProfile,
  magnetosphereOf,
  VAN_ALLEN,
} from "../../core/spaceweather/magnetosphere";
import { windAt } from "../../core/spaceweather/model";
import type { BodyFrame } from "../bodies/Bodies";
import { bodyMeshMatrix } from "../bodies/orient";
import { objectIndex, SCENE_OBJECTS } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-268 (VN-SCN-020): Earth's magnetopause (Shue et al. 1998) and bow shock from the solar wind SWPC measured at L1
// for the hour shown (none outside the span it served), the inner and outer Van Allen belts around the dipole axis
// turned with Earth, and Jupiter's magnetopause at its compressed (45) and expanded (100 Jupiter radii) standoffs.
// Surfaces of revolution from the core profiles (Earth or Jupiter radii), scaled to km; glowing at their rims so
// a shell reads as an outline from outside. True scale only: in exaggerated scale Earth is 1000 times its size and
// its magnetosphere would reach half an AU (VN-SCL-002).

const SUN = 0;
const EARTH = objectIndex(399);
const JUPITER = objectIndex(599);
const EARTH_R = SCENE_OBJECTS[EARTH]!.radiusKm;
const JUPITER_R = SCENE_OBJECTS[JUPITER]!.radiusKm;
const STEPS = 48;
const SEGMENTS = 72;
const UP = new Vector3(0, 1, 0);

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float opacity;
varying vec3 vN;
varying vec3 vV;
void main() {
  #include <logdepthbuf_fragment>
  float rim = 1.0 - abs(dot(normalize(vN), normalize(vV)));
  gl_FragColor = vec4(color * opacity * (0.02 + 0.5 * pow(rim, 4.0)), 1.0);
  #include <colorspace_fragment>
}
`;

function shell(name: string, color: number, opacity: number): Mesh<BufferGeometry, ShaderMaterial> {
  const m = new Mesh(
    new BufferGeometry(),
    new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { color: { value: new Color(color) }, opacity: { value: opacity } },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
  );
  m.name = name;
  m.renderOrder = 3;
  m.frustumCulled = false;
  return m;
}

/** A lathe about local +y from (rho, axis) pairs. */
function lathe(pairs: Float64Array): LatheGeometry {
  const pts: Vector2[] = [];
  for (let i = 0; i < pairs.length; i += 2) pts.push(new Vector2(pairs[i]!, pairs[i + 1]!));
  return new LatheGeometry(pts, SEGMENTS);
}

export function Magnetospheres({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const parts = useMemo(() => {
    const earth = new Group();
    const sunward = new Group();
    const magnetopause = shell("magnetopause", 0x6fb7ff, 0.5);
    const bowShock = shell("bow-shock", 0xffb070, 0.35);
    sunward.add(magnetopause, bowShock);
    const dipole = new Group();
    const inner = shell("van-allen-inner", 0xff7f6f, 0.45);
    inner.geometry = lathe(beltOutline(VAN_ALLEN.inner.lIn, VAN_ALLEN.inner.lOut, STEPS));
    const outer = shell("van-allen-outer", 0x9f8fff, 0.35);
    outer.geometry = lathe(beltOutline(VAN_ALLEN.outer.lIn, VAN_ALLEN.outer.lOut, STEPS));
    dipole.add(inner, outer);
    earth.add(sunward, dipole);
    earth.scale.setScalar(EARTH_R);
    earth.visible = false;
    const jupiter = new Group();
    const jCompressed = shell("jupiter-magnetopause-45", 0x6fb7ff, 0.45);
    jCompressed.geometry = lathe(jupiterMagnetopauseProfile(JUPITER_STANDOFF.compressed, STEPS));
    const jExpanded = shell("jupiter-magnetopause-100", 0x6fb7ff, 0.3);
    jExpanded.geometry = lathe(jupiterMagnetopauseProfile(JUPITER_STANDOFF.expanded, STEPS));
    jupiter.add(jCompressed, jExpanded);
    jupiter.scale.setScalar(JUPITER_R);
    jupiter.visible = false;
    const root = new Group();
    root.add(earth, jupiter);
    return {
      root,
      earth,
      sunward,
      magnetopause,
      bowShock,
      dipole,
      jupiter,
      all: [magnetopause, bowShock, inner, outer, jCompressed, jExpanded],
    };
  }, []);
  useEffect(
    () => () => {
      for (const m of parts.all) {
        m.geometry.dispose();
        m.material.dispose();
      }
    },
    [parts],
  );
  const builtFor = useRef<number | null>(null);
  const s = useMemo(
    () => ({
      rel: new Float64Array(3),
      sun: new Float64Array(3),
      jup: new Float64Array(3),
      axis: new Float64Array(3),
      dir: new Vector3(),
      turn: new Matrix4(),
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const sw = spaceWeatherCache.current;
    const base =
      st.layers.spaceweather && st.layers.bodies && st.scale === "true" && sw !== null && frame.ok[SUN] === 1;
    const earthOn = base && frame.ok[EARTH] === 1 && bodyMeshMatrix(399, st.t, s.turn);
    const jupiterOn = base && frame.ok[JUPITER] === 1;
    parts.earth.visible = earthOn;
    parts.jupiter.visible = jupiterOn;
    toCamera(frame.world, rig.cam, s.sun, 3 * SUN);

    let tag = "";
    if (earthOn) {
      const wind = windAt(sw!, st.t);
      const m = magnetosphereOf(wind);
      const key = m ? wind!.t0 : null;
      if (builtFor.current !== key) {
        builtFor.current = key;
        if (m) {
          parts.magnetopause.geometry.dispose();
          parts.magnetopause.geometry = lathe(magnetopauseProfile(m, STEPS));
          const bs = bowShockProfile(m, STEPS);
          parts.bowShock.geometry.dispose();
          parts.bowShock.geometry = bs ? lathe(bs) : new BufferGeometry();
          parts.bowShock.visible = bs !== null;
        }
      }
      parts.sunward.visible = m !== null;
      tag = m ? `${m.standoff.toFixed(1)},${m.bowShock.toFixed(1)},belts` : "belts";
      toCamera(frame.world, rig.cam, s.rel, 3 * EARTH);
      parts.earth.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
      // sunward axis along the Earth-Sun line
      s.dir.set(s.sun[0]! - s.rel[0]!, s.sun[1]! - s.rel[1]!, s.sun[2]! - s.rel[2]!).normalize();
      parts.sunward.quaternion.setFromUnitVectors(UP, s.dir);
      // dipole axis: body-fixed (x, y, z) is mesh-local (x, z, -y), turned with Earth (orient.ts)
      dipoleAxis(s.axis);
      s.dir.set(s.axis[0]!, s.axis[2]!, -s.axis[1]!).applyMatrix4(s.turn).normalize();
      parts.dipole.quaternion.setFromUnitVectors(UP, s.dir);
    }
    if (canvas.dataset.magnetopause !== tag) canvas.dataset.magnetopause = tag;

    const jtag = jupiterOn ? `${JUPITER_STANDOFF.compressed}-${JUPITER_STANDOFF.expanded}` : "";
    if (canvas.dataset.jupiterMagnetopause !== jtag) canvas.dataset.jupiterMagnetopause = jtag;
    if (jupiterOn) {
      toCamera(frame.world, rig.cam, s.jup, 3 * JUPITER);
      parts.jupiter.position.set(s.jup[0]!, s.jup[1]!, s.jup[2]!);
      s.dir.set(s.sun[0]! - s.jup[0]!, s.sun[1]! - s.jup[1]!, s.sun[2]! - s.jup[2]!).normalize();
      parts.jupiter.quaternion.setFromUnitVectors(UP, s.dir);
    }
  }, PRIORITY.objects);

  return <primitive object={parts.root} />;
}
