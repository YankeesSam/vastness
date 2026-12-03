import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { BufferAttribute, BufferGeometry, CustomBlending, OneFactor, Points, ShaderMaterial } from "three";
import { loadAsset } from "../../app/assets/loader";
import { useView, viewStore } from "../../app/store/view";
import { QUALITY } from "../../core/quality";
import { sceneFromEcliptic } from "../../core/frames";
import type { BodyFrame } from "../bodies/Bodies";
import { useRig } from "../rig";
import { cameraFade } from "./Gaia";
import { colourFromBv, decodeStars, STAR_STRIDE, starAlpha, starSizePx, type StarSet } from "../../core/sky/stars";

// VN-SCN-007: the background stars (public/stars.bin, the Bright Star Catalogue to V 6.5 in the ecliptic J2000
// frame). They are at infinity, so they are drawn at a fixed distance around the camera (which sits at the render
// origin) and only the camera's rotation moves them. Drawn first (opaque pass) with no depth test or write, so
// everything else covers them. Point size and opacity per star come from src/core/sky/stars.ts; the dim setting scales the opacity.
// Loaded after the first frame (VN-PRF-004); the canvas carries data-stars with the count once they are in.
// Outside the solar system they fade out as the Gaia neighbourhood fades in (VN-EXT-020, Gaia.tsx).

/** Distance the star sphere is drawn at, km: inside the far plane (1e12 km). */
const SKY_RADIUS_KM = 1e11;

const vertex = /* glsl */ `
attribute float size;
attribute float alpha;
attribute vec3 tint;
uniform float dim;
uniform float pixelRatio;
varying vec4 vColor;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * pixelRatio;
  vColor = vec4(tint, alpha * dim);
}
`;

const fragment = /* glsl */ `
varying vec4 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vColor.a * (1.0 - smoothstep(0.5, 1.0, d));
  gl_FragColor = vec4(vColor.rgb * a, a);
  #include <colorspace_fragment>
}
`;

/** VN-PRF-003: the stars to magLimit (the quality tier's). */
function starPoints(set: StarSet, pixelRatio: number, magLimit: number): Points<BufferGeometry, ShaderMaterial> {
  let n = 0;
  for (let k = 0; k < set.count; k++) if (set.data[STAR_STRIDE * k + 3]! <= magLimit) n++;
  const pos = new Float32Array(3 * n);
  const tint = new Float32Array(3 * n);
  const size = new Float32Array(n);
  const alpha = new Float32Array(n);
  const ecl = new Float64Array(3);
  const sc = new Float64Array(3);
  for (let k = 0, i = 0; k < set.count; k++) {
    const o = STAR_STRIDE * k;
    if (set.data[o + 3]! > magLimit) continue;
    ecl[0] = set.data[o]!;
    ecl[1] = set.data[o + 1]!;
    ecl[2] = set.data[o + 2]!;
    sceneFromEcliptic(ecl, sc);
    pos[3 * i] = sc[0]! * SKY_RADIUS_KM;
    pos[3 * i + 1] = sc[1]! * SKY_RADIUS_KM;
    pos[3 * i + 2] = sc[2]! * SKY_RADIUS_KM;
    const mag = set.data[o + 3]!;
    colourFromBv(set.data[o + 4]!, tint, 3 * i);
    size[i] = starSizePx(mag);
    alpha[i] = starAlpha(mag);
    i++;
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("tint", new BufferAttribute(tint, 3));
  g.setAttribute("size", new BufferAttribute(size, 1));
  g.setAttribute("alpha", new BufferAttribute(alpha, 1));
  const m = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { dim: { value: 1 }, pixelRatio: { value: pixelRatio } },
    // In the opaque pass (not transparent) so renderOrder -10 puts it before the bodies; added light, alpha too,
    // so the page background shows through between the stars.
    transparent: false,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
  });
  const p = new Points(g, m);
  p.name = "stars";
  p.frustumCulled = false;
  p.renderOrder = -10;
  return p;
}

export function Stars({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const rel = useMemo(() => new Float64Array(3), []);
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const [set, setSet] = useState<StarSet | null>(null);
  const firstFrame = useFirstFrame(canvas);

  useEffect(() => {
    if (!firstFrame || set) return;
    let live = true;
    loadAsset("stars.bin")
      .then((buf) => {
        if (live) setSet(decodeStars(buf));
      })
      .catch((err: unknown) => console.error("stars:", err));
    return () => {
      live = false;
    };
  }, [firstFrame, set]);

  const magLimit = useView((s) => QUALITY[s.quality].starMagLimit);
  const points = useMemo(() => (set ? starPoints(set, dpr, magLimit) : null), [set, dpr, magLimit]);
  useEffect(() => {
    if (!points) return;
    canvas.dataset.stars = String(points.geometry.getAttribute("size").count);
    return () => {
      points.geometry.dispose();
      points.material.dispose();
    };
  }, [points, canvas]);

  useFrame(() => {
    if (!points) return;
    const st = viewStore.getState();
    // VN-EXT-020: outside the solar system the Gaia neighbourhood (Gaia.tsx) takes over from the sky at infinity.
    const dim = st.sky.stars * (1 - cameraFade(frame, rig.cam, rel));
    points.visible = st.layers.stars && dim > 0;
    points.material.uniforms.dim!.value = dim;
  });

  return points ? <primitive object={points} /> : null;
}

/** True once the canvas has data-first-frame="1" (set by the scene's ready marker). */
function useFirstFrame(canvas: HTMLCanvasElement): boolean {
  const [ready, setReady] = useState(canvas.dataset.firstFrame === "1");
  useFrame(() => {
    if (!ready && canvas.dataset.firstFrame === "1") setReady(true);
  });
  return ready;
}
