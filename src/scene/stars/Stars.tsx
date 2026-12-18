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
import { starsAtEpoch, yearsFromTdb } from "../../core/sky/propermotion";

// VN-SCN-007: the background stars (public/stars.bin, the Bright Star Catalogue to V 6.5 in the ecliptic J2000
// frame). They are at infinity, so they are drawn at a fixed distance around the camera (which sits at the render
// origin) and only the camera's rotation moves them. Drawn first (opaque pass) with no depth test or write, so
// everything else covers them. Point size and opacity per star come from src/core/sky/stars.ts; the dim setting scales the opacity.
// Loaded after the first frame (VN-PRF-004); the canvas carries data-stars with the count once they are in.
// Outside the solar system they fade out as the Gaia neighbourhood fades in (VN-EXT-020, Gaia.tsx).
// VN-SCN-023: each star sits where its own motion has carried it at the simulation time plus the deep-time offset
// (src/core/sky/propermotion.ts), brightening or dimming with its distance; recomputed when that epoch moves by a
// year or more. The canvas carries data-star-epoch with the epoch drawn (whole years since J2000).

/** The catalogue, loaded once and shared with the constellation figures (Constellations.tsx). */
let loading: Promise<StarSet> | null = null;
export function loadStars(): Promise<StarSet> {
  loading ??= loadAsset("stars.bin").then(decodeStars);
  return loading;
}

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

interface StarPoints {
  points: Points<BufferGeometry, ShaderMaterial>;
  /** VN-SCN-023: moves the stars to `years` since J2000. */
  place(years: number): void;
  /** The epoch last placed, whole years since J2000 (NaN before the first). */
  years: number;
}

/** VN-PRF-003: the stars to magLimit (the quality tier's, by catalogue magnitude). */
function starPoints(set: StarSet, pixelRatio: number, magLimit: number): StarPoints {
  const kept: number[] = [];
  for (let k = 0; k < set.count; k++) if (set.data[STAR_STRIDE * k + 3]! <= magLimit) kept.push(k);
  const n = kept.length;
  const pos = new Float32Array(3 * n);
  const tint = new Float32Array(3 * n);
  const size = new Float32Array(n);
  const alpha = new Float32Array(n);
  for (let i = 0; i < n; i++) colourFromBv(set.data[STAR_STRIDE * kept[i]! + 4]!, tint, 3 * i);
  const dir = new Float64Array(3 * set.count);
  const mags = new Float32Array(set.count);
  const ecl = new Float64Array(3);
  const sc = new Float64Array(3);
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
  const place = (years: number) => {
    starsAtEpoch(set, years, dir, mags);
    for (let i = 0; i < n; i++) {
      const k = kept[i]!;
      ecl[0] = dir[3 * k]!;
      ecl[1] = dir[3 * k + 1]!;
      ecl[2] = dir[3 * k + 2]!;
      sceneFromEcliptic(ecl, sc);
      pos[3 * i] = sc[0]! * SKY_RADIUS_KM;
      pos[3 * i + 1] = sc[1]! * SKY_RADIUS_KM;
      pos[3 * i + 2] = sc[2]! * SKY_RADIUS_KM;
      size[i] = starSizePx(mags[k]!);
      alpha[i] = starAlpha(mags[k]!);
    }
    for (const a of ["position", "size", "alpha"]) g.getAttribute(a).needsUpdate = true;
  };
  return { points: p, place, years: NaN };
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
    loadStars()
      .then((stars) => {
        if (live) setSet(stars);
      })
      .catch((err: unknown) => console.error("stars:", err));
    return () => {
      live = false;
    };
  }, [firstFrame, set]);

  const magLimit = useView((s) => QUALITY[s.quality].starMagLimit);
  const drawn = useMemo(() => (set ? starPoints(set, dpr, magLimit) : null), [set, dpr, magLimit]);
  const points = drawn?.points ?? null;
  useEffect(() => {
    if (!points) return;
    canvas.dataset.stars = String(points.geometry.getAttribute("size").count);
    return () => {
      points.geometry.dispose();
      points.material.dispose();
    };
  }, [points, canvas]);

  useFrame(() => {
    if (!drawn || !points) return;
    const st = viewStore.getState();
    const years = Math.round(yearsFromTdb(st.t, st.deepYears));
    if (years !== drawn.years) {
      drawn.years = years;
      drawn.place(years);
      canvas.dataset.starEpoch = String(years);
    }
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
