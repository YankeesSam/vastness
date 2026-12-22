import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { BufferAttribute, BufferGeometry, Color, Line, LineSegments, PerspectiveCamera, ShaderMaterial } from "three";
import { useView, viewStore } from "../../app/store/view";
import { BODIES } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import { pixelRadius } from "../../core/labels/declutter";
import { BARYCENTRE_ID, sampleWobble, wobbleLabel, type WobblePath } from "../../core/wobble";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-276 (VN-SCN-024): the path of the Sun's centre about the solar-system barycentre, 1900-2100, and a cross at the
// barycentre, beside the Sun's sphere at its true size (true scale only). The scene is heliocentric, so the path hangs
// on the barycentre's place at the time shown, B(now), and passes through the Sun's centre there.
// The path runs mostly inside or behind the Sun's opaque sphere: both are drawn shrunk toward the camera by one factor
// that brings them in front of the sphere. That leaves every point on its pixel and planets nearer the camera still
// hide it. Lines are dark where they cross the disc and light beside it. The canvas carries data-wobble with the
// barycentre's distance from the Sun's centre in solar radii.

const SUN = 0;
const R_SUN = BODIES[10].radiusKm;
/** No path point is farther than this from the Sun's centre: twice the largest offset, 2.3 solar radii. */
const REACH_KM = 4.6 * R_SUN;
/** The stretch before the time shown drawn bright, s: about one turn of Jupiter. */
const RECENT_S = 12 * 365.25 * 86400;
/** The Sun smaller than this on screen (radius, px): no label. */
const LABEL_MIN_PX = 12;
/** Half the barycentre cross, px. */
const CROSS_PX = 7;
const LABEL_SHIFT_PX = 16;
const PATH_CSS = "#7fd4ff";

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float t;
varying float vT;
varying vec3 vView;
void main() {
  vT = t;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

// sunDir: the Sun's direction in view space; sinSun: the sine of its disc's angular radius.
const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 light;
uniform vec3 dark;
uniform vec3 sunDir;
uniform float sinSun;
uniform float now;
uniform float recent;
varying float vT;
varying vec3 vView;
void main() {
  #include <logdepthbuf_fragment>
  vec3 v = normalize(vView);
  bool onDisc = dot(v, sunDir) > 0.0 && length(cross(v, sunDir)) < sinSun;
  float a = vT <= now && vT > now - recent ? 1.0 : 0.35;
  gl_FragColor = vec4(onDisc ? dark : light, a);
  #include <colorspace_fragment>
}
`;

function material(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: {
      light: { value: new Color(PATH_CSS) },
      dark: { value: new Color("#0b3c8c") },
      sunDir: { value: [0, 0, -1] },
      sinSun: { value: 0 },
      now: { value: 0 },
      recent: { value: RECENT_S },
    },
    transparent: true,
    depthWrite: false,
  });
}

/** The path's vertices, km from the barycentre in the scene frame, with their times. */
function pathGeometry(path: WobblePath): BufferGeometry {
  const n = path.t.length;
  const pos = new Float32Array(3 * n);
  const sc = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    sceneFromEcliptic(path.km.subarray(3 * i, 3 * i + 3), sc);
    pos.set(sc, 3 * i);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("t", new BufferAttribute(Float32Array.from(path.t), 1));
  return g;
}

export function SunWobble({ eph, frame, board }: { eph: Ephemeris | null; frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);
  const invalidate = useThree((s) => s.invalidate);
  const on = useView((s) => s.layers.wobble);
  const ready = useRef(false);

  const x = useMemo(() => {
    const mat = material();
    const line = new Line(new BufferGeometry(), mat);
    line.name = "sun-wobble";
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1, 0]), 3));
    g.setAttribute("t", new BufferAttribute(new Float32Array(4), 1));
    const crossMat = material();
    crossMat.uniforms.recent!.value = 1; // t = now = 0: always bright
    const cross = new LineSegments(g, crossMat);
    cross.name = "barycentre";
    for (const o of [line, cross]) {
      o.frustumCulled = false;
      o.visible = false;
      o.renderOrder = 11; // over the Sun's glow (10)
    }
    return {
      line,
      cross,
      st: new Float64Array(6),
      sc: new Float64Array(3),
      sun: new Float64Array(3),
    };
  }, []);
  useEffect(
    () => () => {
      for (const o of [x.line, x.cross]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [x],
  );

  // the 200 years of barycentre chunks (85 kB) load when the layer is first shown
  useEffect(() => {
    if (!on || !eph || ready.current) return;
    let live = true;
    sampleWobble(eph)
      .then((path) => {
        if (!live || !path) return;
        x.line.geometry.dispose();
        x.line.geometry = pathGeometry(path);
        ready.current = true;
        invalidate();
      })
      .catch((err: unknown) => console.error("sun's wobble:", err));
    return () => {
      live = false;
    };
  }, [on, eph, x, invalidate]);

  useFrame(() => {
    const st = viewStore.getState();
    const show =
      st.layers.wobble &&
      ready.current &&
      frame.ok[SUN] === 1 &&
      frame.scale.amount === 0 &&
      eph !== null &&
      eph.state(BARYCENTRE_ID, st.t, x.st) === "ok";
    x.line.visible = show;
    x.cross.visible = show;
    if (!show) {
      if (canvas.dataset.wobble !== undefined) delete canvas.dataset.wobble;
      return;
    }
    toCamera(frame.world, rig.cam, x.sun, 3 * SUN);
    const d = Math.hypot(x.sun[0]!, x.sun[1]!, x.sun[2]!);
    sceneFromEcliptic(x.st, x.sc);
    const bx = x.sun[0]! + x.sc[0]!;
    const by = x.sun[1]! + x.sc[1]!;
    const bz = x.sun[2]! + x.sc[2]!;
    // the farthest path point ends just nearer than the sphere's near side
    const k = (0.99 * Math.max(d - R_SUN, 1)) / (d + REACH_KM);
    x.line.position.set(k * bx, k * by, k * bz);
    x.line.scale.setScalar(k);
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    const dB = Math.hypot(bx, by, bz);
    x.cross.position.copy(x.line.position);
    x.cross.quaternion.copy(camera.quaternion);
    x.cross.scale.setScalar((k * dB * CROSS_PX * 2 * Math.tan(fov / 2)) / height);
    camera.updateMatrixWorld();
    const m = camera.matrixWorldInverse.elements;
    for (const o of [x.line, x.cross]) {
      const u = o.material.uniforms;
      const dir = u.sunDir!.value as number[];
      for (let i = 0; i < 3; i++) dir[i] = (m[i]! * x.sun[0]! + m[4 + i]! * x.sun[1]! + m[8 + i]! * x.sun[2]!) / d;
      u.sinSun!.value = Math.min(1, R_SUN / d);
    }
    x.line.material.uniforms.now!.value = st.t;
    const off = Math.hypot(x.sc[0]!, x.sc[1]!, x.sc[2]!);
    if (st.layers.labels && pixelRadius(R_SUN, d, fov, height) > LABEL_MIN_PX) {
      // set off up or down the screen, away from the Sun's own label (the barycentre can sit on the Sun's centre)
      const away = m[1]! * x.sc[0]! + m[5]! * x.sc[1]! + m[9]! * x.sc[2]! > 0 ? 1 : -1;
      const s = (away * dB * LABEL_SHIFT_PX * 2 * Math.tan(fov / 2)) / height;
      pushDeep(board, wobbleLabel(off), PATH_CSS, bx + s * m[1]!, by + s * m[5]!, bz + s * m[9]!, 3);
    }
    // For e2e specs.
    const tag = (off / R_SUN).toFixed(2);
    if (canvas.dataset.wobble !== tag) canvas.dataset.wobble = tag;
  }, PRIORITY.objects);

  return (
    <>
      <primitive object={x.line} />
      <primitive object={x.cross} />
    </>
  );
}
