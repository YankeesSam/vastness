import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, Points, ShaderMaterial } from "three";
import { loadAsset } from "../../app/assets/loader";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  decodeGaia,
  GAIA_MIN_ALPHA,
  GAIA_STRIDE,
  gaiaPositionAt,
  neighbourhoodFade,
  PC_KM,
  type GaiaSet,
} from "../../core/sky/gaia";
import { yearsFromTdb } from "../../core/sky/propermotion";
import { colourFromTemperature, STAR_MAG_LIMIT } from "../../core/sky/stars";
import type { BodyFrame } from "../bodies/Bodies";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// VN-EXT-020: the Gaia DR3 neighbourhood (public/stars/gaia.bin, src/core/sky/gaia.ts): stars within 50 pc at their
// distances. Shown with the stars layer once the camera has left the solar system (neighbourhoodFade of its distance
// from the Sun); the bright-star sky fades out by the same amount (Stars.tsx). Loaded the first time the camera goes
// out that far, never on the first frame (VN-PRF-004). Positions are km from the Sun in float32 (about 1e8 km of
// rounding at 50 pc: nothing at that scale); the group sits at Sun - camera, taken in float64 (ADR-0004). Each
// star's apparent magnitude from the camera is worked out in the vertex shader (distance modulus), with the sky's
// size and opacity ramps (stars.ts) and the floor opacity of gaia.ts. The canvas carries data-gaia with the count
// drawn while shown.
// T-295 (VN-SCN-023): the neighbours move with the star epoch (simulation time plus the deep-time offset, as the sky
// does in Stars.tsx), each on a straight line at its Gaia space velocity (gaiaPositionAt); the positions are rebuilt
// when the epoch, rounded to the year, changes, and the canvas carries it as data-gaia-epoch.

const SUN = 0;

const vertex = /* glsl */ `
attribute float absMag;
attribute vec3 tint;
uniform float dim;
uniform float pixelRatio;
varying vec4 vColor;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
  float dpc = max(length(mv.xyz) / ${PC_KM.toExponential(10)}, 1e-6);
  float m = absMag + 5.0 * log(dpc) / log(10.0) - 5.0;
  gl_PointSize = clamp(1.0 + 0.75 * (${STAR_MAG_LIMIT.toFixed(1)} - m), 1.0, 6.0) * pixelRatio;
  float a = min(1.0, 0.25 * sqrt(pow(10.0, -0.4 * (m - ${STAR_MAG_LIMIT.toFixed(1)}))));
  vColor = vec4(tint, max(${GAIA_MIN_ALPHA.toFixed(2)}, a) * dim);
}
`;

const fragment = /* glsl */ `
varying vec4 vColor;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vColor.a * (1.0 - smoothstep(0.5, 1.0, d));
  gl_FragColor = vec4(vColor.rgb * a, a);
  #include <colorspace_fragment>
}
`;

interface Drawn {
  points: Points<BufferGeometry, ShaderMaterial>;
  /** Moves every star to `years` (Julian years since J2000). */
  place: (years: number) => void;
  years: number;
}

function gaiaPoints(set: GaiaSet, pixelRatio: number): Drawn {
  const pos = new Float32Array(3 * set.count);
  const tint = new Float32Array(3 * set.count);
  const absMag = new Float32Array(set.count);
  const ecl = new Float64Array(3);
  const sc = new Float64Array(3);
  for (let k = 0; k < set.count; k++) {
    const o = GAIA_STRIDE * k;
    absMag[k] = set.data[o + 3]!;
    colourFromTemperature(set.data[o + 4]!, tint, 3 * k);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("tint", new BufferAttribute(tint, 3));
  g.setAttribute("absMag", new BufferAttribute(absMag, 1));
  const m = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { dim: { value: 0 }, pixelRatio: { value: pixelRatio } },
    // Added light like the sky (Stars.tsx), but depth-tested so the bodies hide the stars behind them.
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
  });
  const p = new Points(g, m);
  p.name = "gaia";
  p.frustumCulled = false;
  const place = (years: number) => {
    for (let k = 0; k < set.count; k++) {
      gaiaPositionAt(set, k, years, ecl);
      ecl[0] = ecl[0]! * PC_KM;
      ecl[1] = ecl[1]! * PC_KM;
      ecl[2] = ecl[2]! * PC_KM;
      sceneFromEcliptic(ecl, sc);
      pos[3 * k] = sc[0]!;
      pos[3 * k + 1] = sc[1]!;
      pos[3 * k + 2] = sc[2]!;
    }
    g.getAttribute("position").needsUpdate = true;
  };
  return { points: p, place, years: NaN };
}

/** VN-EXT-020: how far the neighbourhood shows for this frame (0 inside the solar system), from the camera's distance to the Sun. */
export function cameraFade(frame: BodyFrame, cam: Float64Array, rel: Float64Array): number {
  if (frame.ok[SUN] !== 1) return 0;
  toCamera(frame.world, cam, rel, 3 * SUN);
  return neighbourhoodFade(Math.hypot(rel[0]!, rel[1]!, rel[2]!));
}

export function GaiaStars({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const [want, setWant] = useState(false);
  const [set, setSet] = useState<GaiaSet | null>(null);
  const rel = useMemo(() => new Float64Array(3), []);
  const group = useRef<Drawn | null>(null);

  useEffect(() => {
    if (!want || set) return;
    let live = true;
    loadAsset("stars/gaia.bin")
      .then((buf) => {
        if (live) setSet(decodeGaia(buf));
      })
      .catch((err: unknown) => console.error("gaia:", err));
    return () => {
      live = false;
    };
  }, [want, set]);

  const drawn = useMemo(() => (set ? gaiaPoints(set, dpr) : null), [set, dpr]);
  const points = drawn?.points ?? null;
  useEffect(() => {
    group.current = drawn;
    return () => {
      if (!drawn) return;
      drawn.points.geometry.dispose();
      drawn.points.material.dispose();
    };
  }, [drawn]);

  useFrame(() => {
    const st = viewStore.getState();
    const fade = st.layers.stars ? cameraFade(frame, rig.cam, rel) : 0;
    if (fade > 0 && !want) setWant(true);
    const d = group.current;
    let tag = "";
    if (d) {
      const p = d.points;
      p.visible = fade > 0 && st.sky.stars > 0;
      if (p.visible) {
        const years = Math.round(yearsFromTdb(st.t, st.deepYears));
        if (years !== d.years) {
          d.years = years;
          d.place(years);
          canvas.dataset.gaiaEpoch = String(years);
        }
        p.position.set(rel[0]!, rel[1]!, rel[2]!);
        p.material.uniforms.dim!.value = fade * st.sky.stars;
        tag = String(p.geometry.getAttribute("absMag").count);
      }
    }
    if ((canvas.dataset.gaia ?? "") !== tag) {
      if (tag) canvas.dataset.gaia = tag;
      else delete canvas.dataset.gaia;
    }
  }, PRIORITY.objects);

  return points ? <primitive object={points} /> : null;
}
