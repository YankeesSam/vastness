import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, CustomBlending, Mesh, OneFactor, PlaneGeometry, ShaderMaterial } from "three";
import { viewStore } from "../../app/store/view";
import { glowRadiusKm } from "../../core/sky/glow";
import type { BodyFrame } from "../bodies/Bodies";
import { toCamera } from "../origin";
import { useRig, viewFov } from "../rig";
import { PRIORITY } from "../Scene";

// VN-SCN-005: the Sun's glow, a disc at the Sun facing the camera's position (the render origin), drawn additively
// after the bodies (planets in front hide it through the logarithmic depth test; the Sun's own sphere hides the part
// behind it). Its size and brightness come from the sky settings; the radius and profile from src/core/sky/glow.ts
// (the profile below is glowProfile).

/** Farthest the glow quad is drawn from the camera, km (the old camera limit, where it still drew right). */
const GLOW_MAX_KM = 1e11;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float brightness;
uniform vec3 color;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float x = min(1.0, length(vUv));
  float edge = (1.0 - x) * (1.0 - x);
  float i = brightness * edge * (0.35 * exp(-6.0 * x) + 0.65 * (1.0 - x));
  gl_FragColor = vec4(color * min(i, 1.0), min(i, 1.0));
  #include <colorspace_fragment>
}
`;

/** The Sun's index in the frame (DRAWN_BODIES starts with the Sun). */
const SUN = 0;

export function SunGlow({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const size = useThree((s) => s.size);
  const mesh = useMemo(() => {
    const m = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { brightness: { value: 1 }, color: { value: new Color(1, 0.93, 0.78) } },
        transparent: true,
        depthWrite: false,
        // added light, alpha too, so the page background shows through where the glow fades
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
      }),
    );
    m.name = "sun-glow";
    m.frustumCulled = false;
    m.renderOrder = 10;
    m.visible = false;
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh],
  );
  const rel = useMemo(() => new Float64Array(3), []);

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.bodies && frame.ok[SUN] === 1 && st.sky.glow > 0;
    mesh.visible = on;
    if (!on) return;
    toCamera(frame.world, rig.cam, rel, 3 * SUN);
    const d = Math.hypot(rel[0]!, rel[1]!, rel[2]!);
    // T-122: past GLOW_MAX_KM (the camera reaches 65 pc for the Gaia neighbourhood) a quad that far off interpolates
    // its corners wrongly and shows as a wedge; it is drawn on the same line of sight at GLOW_MAX_KM, scaled by the
    // same factor, so it covers the same pixels.
    const k = d > GLOW_MAX_KM ? GLOW_MAX_KM / d : 1;
    mesh.position.set(rel[0]! * k, rel[1]! * k, rel[2]! * k);
    // T-303 (D-043): square to the line of sight, not to the view axis. With the camera's own rotation and
    // the Sun beside the view, the quad's plane passes close to the camera, and from inside the glow's radius it
    // greyed the whole view.
    mesh.lookAt(0, 0, 0);
    mesh.scale.setScalar(k * glowRadiusKm(frame.radius[SUN]!, d, viewFov(rig), size.height, st.sky.glowSize));
    mesh.material.uniforms.brightness!.value = st.sky.glow;
  }, PRIORITY.objects);

  return <primitive object={mesh} />;
}
