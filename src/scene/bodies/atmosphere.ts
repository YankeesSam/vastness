import {
  BackSide,
  Color,
  CustomBlending,
  OneFactor,
  ShaderMaterial,
  Vector3,
  type MeshLambertMaterial,
  type Texture,
} from "three";
import nightlights from "../../../data/nightlights.json";
import { LIMB_TAU0 } from "../../core/atmosphere";

// T-257 (VN-SCN-018): Earth's city lights on its night side (NASA Black Marble 2016, data/nightlights.json) and the
// atmospheric limb glow of Earth, Venus, Mars and Titan. The GLSL twins nightLightsWeight, limbGlow and limbLight in
// src/core/atmosphere.ts (tested there). Positions are camera-relative (the floating origin, ADR-0004), in km.

/** Earth's night map, for BodyTextures (keyed by Earth's Horizons ID). */
export const NIGHT_FILES: ReadonlyMap<number, string> = new Map([[399, `textures/${nightlights.file}`]]);

/** The lights' brightness against the lit day side (their map is sRGB, its dim towns a few percent linear). */
export const NIGHT_GAIN = 1.6;

export interface NightUniforms {
  nightOn: { value: number };
  nightMap: { value: Texture | null };
  /** Earth's centre, camera-relative, km. */
  nightCentre: { value: Vector3 };
}

export function nightUniforms(): NightUniforms {
  return { nightOn: { value: 0 }, nightMap: { value: null }, nightCentre: { value: new Vector3() } };
}

/**
 * Adds the city lights to Earth's (shadowed Lambert) material as emitted light, weighted by how far the Sun is below
 * the horizon at each point (nightLightsWeight). Reads vShadowPos and shadowSun from shadowedLambert.
 */
export function withNightLights(m: MeshLambertMaterial, u: NightUniforms): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float nightOn;\nuniform sampler2D nightMap;\nuniform vec3 nightCentre;",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
#ifdef USE_MAP
if (nightOn > 0.5) {
  float nightCos = dot(normalize(vShadowPos - nightCentre), normalize(shadowSun.xyz - vShadowPos));
  float nightWeight = 1.0 - smoothstep(-0.1, 0.05, nightCos);
  totalEmissiveRadiance += ${NIGHT_GAIN.toFixed(3)} * nightWeight * texture2D(nightMap, vMapUv).rgb;
}
#endif`,
      );
  };
  const key = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${key()}-night`;
}

export interface LimbUniforms {
  limbColour: { value: Color };
  /** Drawn radius of the surface, km. */
  limbRadius: { value: number };
  /** Drawn (exaggerated) scale height, km. */
  limbScale: { value: number };
  /** Outer radius of the shell, km (the mesh's scale). */
  limbOuter: { value: number };
  /** Unit vector from the body's centre to the Sun. */
  limbSun: { value: Vector3 };
}

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float limbOuter;
varying vec3 vLimbLocal;
varying vec3 vLimbWorld;
void main() {
  // the shell is not turned: local axes are the scene's, and position * limbOuter is km from the centre, exact
  vLimbLocal = position * limbOuter;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vLimbWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 limbColour;
uniform float limbRadius;
uniform float limbScale;
uniform vec3 limbSun;
varying vec3 vLimbLocal;
varying vec3 vLimbWorld;
void main() {
  #include <logdepthbuf_fragment>
  vec3 ray = vLimbWorld - cameraPosition;
  float len = length(ray);
  vec3 d = ray / len;
  // closest approach to the centre between the camera and this (far) side of the shell
  float t = clamp(dot(vLimbLocal, d), 0.0, len);
  vec3 p = vLimbLocal - d * t;
  float h = max(length(p) - limbRadius, 0.0);
  float glow = 1.0 - exp(-${LIMB_TAU0.toFixed(1)} * exp(-h / limbScale));
  float light = smoothstep(-0.25, 0.3, dot(normalize(p), limbSun));
  vec3 c = limbColour * glow * light;
  // premultiplied: added to what is behind; alpha as bright as the glow, so the (transparent) canvas stays clear around it
  gl_FragColor = vec4(c, max(c.r, max(c.g, c.b)));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** The limb shell's material: drawn from inside (back faces), added to what is behind, hidden by the body itself. */
export function limbMaterial(colour: readonly [number, number, number]): ShaderMaterial & { uniforms: LimbUniforms } {
  const uniforms: LimbUniforms = {
    limbColour: { value: new Color(colour[0], colour[1], colour[2]) },
    limbRadius: { value: 1 },
    limbScale: { value: 1 },
    limbOuter: { value: 1 },
    limbSun: { value: new Vector3(1, 0, 0) },
  };
  return new ShaderMaterial({
    uniforms: uniforms as unknown as ShaderMaterial["uniforms"],
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: BackSide,
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
    depthWrite: false,
  }) as ShaderMaterial & { uniforms: LimbUniforms };
}
