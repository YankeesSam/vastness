import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
} from "three";
import sun from "../../../data/sun.json";
import { loadAsset } from "../../app/assets/loader";
import { viewStore } from "../../app/store/view";
import { VERTICAL_FOV_DEG } from "../../core/camera/presets";
import { tdbFromIso } from "../../core/spaceweather/cme";
import {
  AIA171_GLSL,
  discColour,
  imageMatrix,
  intensityGain,
  LIMB_U_VISIBLE,
  nearestIndex,
  WEIGHT_FULL_Z,
  WEIGHT_START_Z,
} from "../../core/spaceweather/sunimage";
import { DISC, hmiNear, rasterDisc, regionSpots, sunB0 } from "../../core/spaceweather/srs";
import { srsReportAt } from "../../app/assets/srs";
import type { SunView } from "../../app/store/view";
import type { BodyFrame } from "../bodies/Bodies";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-104 (VN-EXT-009): the real Sun. With the space weather layer on and the Sun drawn larger than MIN_PX, the
// Helioviewer SDO/AIA 171 image nearest the time shown (data/sun.json, public/sun) lies on the Sun's sphere over the
// hemisphere that faced the observer at the image time, turned with the Sun's rotation to the time shown (T-160,
// D-031). T-204 (D-033): its far-side companion, taken half a synodic rotation away, covers the other hemisphere; the
// two blend where both see a point, and what neither sees well is the plain Sun in the image's own colour, so there
// is no blank side and no seam. T-264 (VN-EXT-035): for 2011-2014 the far side is instead STEREO-A's and STEREO-B's
// EUVI 171 views of the same moment, each placed from its spacecraft's own direction; the three blend the same way. The corona beyond the limb is not drawn. One pair is held at a time and only fetched
// when needed; the dates are on the canvas (data-sun-image, data-sun-back) and in the space weather panel.

/** One image entry of data/sun.json (tools/helioviewer/select.ts SunImage), with its far-side companion (T-203). */
interface SunEntry {
  file: string;
  imageDate: string;
  diskFraction: number;
  back?: { file: string; imageDate: string; diskFraction: number };
  /** T-264: STEREO-A then STEREO-B, each with its spacecraft's Stonyhurst place (degrees). */
  stereo?: Array<{ file: string; imageDate: string; diskFraction: number; observerLon: number; observerLat: number }>;
}

/** The far-side images of an entry: its two STEREO views, else its companion, each with its observer (T-264). */
function farSide(e: SunEntry) {
  if (e.stereo)
    return e.stereo.map((s) => ({
      ...s,
      t: tdbFromIso(s.imageDate),
      observer: { lon: s.observerLon, lat: s.observerLat },
    }));
  return e.back ? [{ ...e.back, t: tdbFromIso(e.back.imageDate), observer: undefined }] : [];
}

export const SUN_IMAGES = (sun.images as SunEntry[]).map((i) => ({
  ...i,
  t: tdbFromIso(i.imageDate),
  view: "euv" as SunView,
}));
/** T-145 (VN-EXT-033): SDO/HMI continuum images for the same dates (visible light, sunspots). */
export const SUN_VISIBLE = ((sun.visible ?? []) as SunEntry[]).map((i) => ({
  ...i,
  t: tdbFromIso(i.imageDate),
  view: "visible" as SunView,
}));
/** Both views in one list (an image's key is its index here); per view the times and where its images start. */
const ALL = [...SUN_IMAGES, ...SUN_VISIBLE];
/** Each image's far-side images with their times and observers (T-264), by key. */
const FAR = ALL.map(farSide);
const VIEW_LIST: Record<SunView, { times: Float64Array; offset: number }> = {
  euv: { times: Float64Array.from(SUN_IMAGES, (i) => i.t), offset: 0 },
  visible: { times: Float64Array.from(SUN_VISIBLE, (i) => i.t), offset: SUN_IMAGES.length },
};
/** Drawn radius (px) above which the image is shown and fetched. */
export const MIN_PX = 20;
const SUN = 0;
const FOV = (VERTICAL_FOV_DEG * Math.PI) / 180;

/** The view used: visible light only when the build has those images. */
export const sunViewUsed = (view: SunView): SunView =>
  view === "visible" && SUN_VISIBLE.length > 0 ? "visible" : "euv";

/** Key (index into both lists) of the image the scene would show at t in a view, or -1. */
function keyAt(t: number, view: SunView): number {
  const l = VIEW_LIST[sunViewUsed(view)];
  const i = nearestIndex(l.times, t);
  return i < 0 ? -1 : l.offset + i;
}

/** The image the scene would show at t (also for the panel). */
export function sunImageAt(t: number, view: SunView = "euv") {
  const k = keyAt(t, view);
  return k < 0 ? null : ALL[k]!;
}

/** T-162 (VN-EXT-033): pixels of the disc drawn from a region summary. */
export const SRS_SIZE = 512;

/**
 * T-162 (VN-EXT-033): in visible light, when no HMI image is within HMI_NEAR_DAYS of the time shown, the NOAA SWPC
 * region summary nearest it (within a day) is drawn instead, on a limb-darkened disc; null when an image is near,
 * in the extreme-ultraviolet view, or when no summary is loaded for the date.
 */
export function visibleSrsAt(t: number, view: SunView) {
  if (sunViewUsed(view) !== "visible") return null;
  const img = sunImageAt(t, view);
  if (img && hmiNear(img.t, t)) return null;
  return srsReportAt(t);
}

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
varying float vMu;
void main() {
  vDir = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // cosine between the surface normal and the line of sight, for the camera's limb darkening
  vMu = dot(normalize(normalMatrix * position), normalize(-mv.xyz));
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

// T-160, T-204: each fragment's direction from the Sun's centre (scene axes, the mesh is not rotated) goes through
// each image's matrix to where that surface point was in that image. The weights are blendWeights in
// src/core/spaceweather/sunimage.ts; each image's limb darkening (law ldU) is divided out and the camera's applied.
const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D map;
uniform sampler2D mapBack;
uniform sampler2D mapBack2;
uniform float disk;
uniform float diskBack;
uniform float diskBack2;
uniform float hasBack;
uniform float hasBack2;
uniform float gainBack;
uniform float gainBack2;
uniform float ldU;
uniform vec3 base;
uniform mat3 toImage;
uniform mat3 toBack;
uniform mat3 toBack2;
varying vec3 vDir;
varying float vMu;
float ld(float mu) { return 1.0 - ldU * (1.0 - clamp(mu, 0.0, 1.0)); }
${AIA171_GLSL}
// a far-side image as drawn: as served (gain 0), or a STEREO EUVI one in the AIA 171 colours at a matched brightness
// (textures are sampled in linear light; the table and the gain are in sRGB, as the files and discColour are)
vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}
vec3 toLinear(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c));
}
vec3 farColour(vec3 c, float gain) {
  if (gain <= 0.0) return c;
  vec3 s = toSrgb(c);
  return toLinear(aia171(gain * (s.r + s.g + s.b) / 3.0));
}
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vDir);
  vec3 qf = toImage * d;
  vec3 qb = toBack * d;
  vec3 qb2 = toBack2 * d;
  float wf = smoothstep(${WEIGHT_START_Z.toFixed(3)}, ${WEIGHT_FULL_Z.toFixed(3)}, qf.z);
  float wb = hasBack * smoothstep(${WEIGHT_START_Z.toFixed(3)}, ${WEIGHT_FULL_Z.toFixed(3)}, qb.z);
  float wb2 = hasBack2 * smoothstep(${WEIGHT_START_Z.toFixed(3)}, ${WEIGHT_FULL_Z.toFixed(3)}, qb2.z);
  float sum = wf + wb + wb2;
  float wBase = 0.0;
  if (sum >= 1.0) { wf /= sum; wb /= sum; wb2 /= sum; } else { wBase = 1.0 - sum; }
  // the plain Sun: the image's own colour, faintly mottled (illustrative, not data) so it does not read as a flat band
  float mottle = 0.55 * noise(d * 18.0) + 0.3 * noise(d * 41.0) + 0.15 * noise(d * 90.0);
  vec3 c = wBase * base * (0.75 + 0.5 * mottle);
  if (wf > 0.0) c += wf * texture2D(map, 0.5 + 0.5 * disk * qf.xy).rgb / ld(qf.z);
  if (wb > 0.0) c += wb * farColour(texture2D(mapBack, 0.5 + 0.5 * diskBack * qb.xy).rgb, gainBack) / ld(qb.z);
  if (wb2 > 0.0) c += wb2 * farColour(texture2D(mapBack2, 0.5 + 0.5 * diskBack2 * qb2.xy).rgb, gainBack2) / ld(qb2.z);
  gl_FragColor = vec4(c * ld(vMu), 1.0);
  #include <colorspace_fragment>
}
`;

/** Bitmap pixels for the plain Sun's colour: the image drawn small. */
const COLOUR_PX = 32;

/** The mean sRGB bytes of the middle of an image's disc, or null where no 2D canvas is available. */
function bitmapMean(bitmap: ImageBitmap, diskFraction: number): [number, number, number] | null {
  const c = new OffscreenCanvas(COLOUR_PX, COLOUR_PX).getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  c.drawImage(bitmap, 0, 0, COLOUR_PX, COLOUR_PX);
  return discColour(c.getImageData(0, 0, COLOUR_PX, COLOUR_PX).data, COLOUR_PX, diskFraction);
}

function bitmapColour(mean: [number, number, number] | null, out: Color): Color {
  if (!mean) return out.setRGB(1, 0.9, 0.7, SRGBColorSpace);
  return out.setRGB(mean[0] / 255, mean[1] / 255, mean[2] / 255, SRGBColorSpace);
}

async function decode(file: string): Promise<ImageBitmap> {
  const buf = await loadAsset(`sun/${file}`);
  // ImageBitmaps ignore Texture.flipY: flip while decoding (three.js maps v = 0 to the bottom row).
  return createImageBitmap(new Blob([buf], { type: "image/png" }), { imageOrientation: "flipY" });
}

function bitmapTexture(bitmap: ImageBitmap): Texture {
  const t = new Texture(bitmap);
  t.flipY = false;
  t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function SunImage({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const st = useMemo(
    () => ({
      shown: -1,
      loading: -1,
      /** The date of the region summary drawn, or "" when an image is. */
      srsDate: "",
      srsT: 0,
      texture: null as Texture | null,
      backTexture: null as Texture | null,
      back2Texture: null as Texture | null,
      rel: new Float64Array(3),
      m: new Float64Array(9),
      mb: new Float64Array(9),
      mb2: new Float64Array(9),
    }),
    [],
  );
  const mesh = useMemo(() => {
    const m = new Mesh(
      new SphereGeometry(1, 96, 48),
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          map: { value: null },
          mapBack: { value: null },
          mapBack2: { value: null },
          disk: { value: 0.78 },
          diskBack: { value: 0.78 },
          diskBack2: { value: 0.78 },
          hasBack: { value: 0 },
          hasBack2: { value: 0 },
          gainBack: { value: 0 },
          gainBack2: { value: 0 },
          ldU: { value: 0 },
          base: { value: new Color(1, 0.9, 0.7) },
          toImage: { value: new Matrix3() },
          toBack: { value: new Matrix3() },
          toBack2: { value: new Matrix3() },
        },
      }),
    );
    m.name = "sun-image";
    m.frustumCulled = false;
    m.renderOrder = 9;
    m.visible = false;
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
      st.texture?.dispose();
      st.backTexture?.dispose();
      st.back2Texture?.dispose();
    },
    [mesh, st],
  );

  const setBack = (t: Texture | null, t2: Texture | null = null) => {
    st.backTexture?.dispose();
    st.back2Texture?.dispose();
    st.backTexture = t;
    st.back2Texture = t2;
    const u = mesh.material.uniforms;
    u.mapBack!.value = t;
    u.hasBack!.value = t ? 1 : 0;
    u.mapBack2!.value = t2;
    u.hasBack2!.value = t2 ? 1 : 0;
  };

  const load = (i: number) => {
    st.loading = i;
    const img = ALL[i]!;
    const far = farSide(img);
    Promise.all([decode(img.file), ...far.map((f) => decode(f.file))])
      .then(([front, ...backs]) => {
        if (st.loading !== i) {
          front!.close();
          for (const b of backs) b.close();
          return;
        }
        const u = mesh.material.uniforms;
        const mean = bitmapMean(front!, img.diskFraction);
        bitmapColour(mean, u.base!.value as Color);
        // T-264: STEREO views recoloured to the front's AIA 171 table at its brightness
        far.forEach((f, k) => {
          const m = f.observer && mean ? bitmapMean(backs[k]!, f.diskFraction) : null;
          u[k === 0 ? "gainBack" : "gainBack2"]!.value = m && mean ? intensityGain(mean, m) : 0;
        });
        st.texture?.dispose();
        st.texture = bitmapTexture(front!);
        st.shown = i;
        st.loading = -1;
        u.map!.value = st.texture;
        u.disk!.value = img.diskFraction;
        u.ldU!.value = img.view === "visible" ? LIMB_U_VISIBLE : 0;
        setBack(backs[0] ? bitmapTexture(backs[0]) : null, backs[1] ? bitmapTexture(backs[1]) : null);
        if (far[0]) u.diskBack!.value = far[0].diskFraction;
        if (far[1]) u.diskBack2!.value = far[1].diskFraction;
      })
      .catch((e: unknown) => {
        console.error("sun image:", e);
        st.loading = -1;
      });
  };

  const showSrs = (day: { date: string; regions: Parameters<typeof regionSpots>[0][] | null }, t: number) => {
    const b0 = sunB0(t);
    const spots = (day.regions ?? []).flatMap((r) => regionSpots(r, b0));
    const tex = new DataTexture(
      rasterDisc(spots, SRS_SIZE, new Uint8Array(SRS_SIZE * SRS_SIZE * 4)),
      SRS_SIZE,
      SRS_SIZE,
    );
    tex.format = RGBAFormat;
    tex.colorSpace = SRGBColorSpace;
    tex.magFilter = LinearFilter;
    tex.minFilter = LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    st.texture?.dispose();
    st.texture = tex;
    st.shown = -1;
    st.loading = -1;
    st.srsDate = day.date;
    st.srsT = t;
    const u = mesh.material.uniforms;
    u.map!.value = tex;
    u.disk!.value = 1;
    // the drawn disc's own darkening law; its far side is the plain photosphere in the disc's colour
    u.ldU!.value = DISC.limbDarkening;
    const [r, g, b] = discColour(tex.image.data as Uint8Array, SRS_SIZE, 1);
    (u.base!.value as Color).setRGB(r / 255, g / 255, b / 255, SRGBColorSpace);
    setBack(null);
  };

  useFrame(() => {
    const v = viewStore.getState();
    let on = v.layers.spaceweather && v.layers.bodies && frame.ok[SUN] === 1 && SUN_IMAGES.length > 0;
    let d = 0;
    let r = 0;
    if (on) {
      toCamera(frame.world, rig.cam, st.rel, 3 * SUN);
      d = Math.hypot(st.rel[0]!, st.rel[1]!, st.rel[2]!);
      r = frame.radius[SUN]!;
      const px = (r / Math.max(d, r) / Math.tan(FOV / 2)) * (size.height / 2);
      on = px >= MIN_PX && d > r * 1.02;
    }
    if (on) {
      const srs = visibleSrsAt(v.t, v.sunView);
      if (srs) {
        if (st.srsDate !== srs.day.date) showSrs(srs.day, srs.t);
      } else {
        if (st.srsDate) {
          // back to an image: drop the drawn disc until the image has loaded
          st.srsDate = "";
          st.texture?.dispose();
          st.texture = null;
          st.shown = -1;
          setBack(null);
        }
        const want = keyAt(v.t, v.sunView);
        if (want !== st.shown && want !== st.loading) load(want);
      }
    }
    on = on && st.texture !== null;
    mesh.visible = on;
    const fromSrs = st.srsDate !== "";
    const tag = !on ? "" : fromSrs ? `${st.srsDate}T00:00:00Z` : ALL[st.shown]!.imageDate;
    const viewTag = !on ? "" : fromSrs ? "visible" : ALL[st.shown]!.view;
    const sourceTag = !on ? "" : fromSrs ? "srs" : "image";
    if (canvas.dataset.sunView !== viewTag) canvas.dataset.sunView = viewTag;
    if (canvas.dataset.sunImage !== tag) canvas.dataset.sunImage = tag;
    if (canvas.dataset.sunSource !== sourceTag) canvas.dataset.sunSource = sourceTag;
    const far = on && !fromSrs && st.backTexture ? FAR[st.shown]! : [];
    const backTag = far[0]?.imageDate ?? "";
    if (canvas.dataset.sunBack !== backTag) canvas.dataset.sunBack = backTag;
    // T-264: "stereo" when the far side is STEREO-A and B of the same moment, "companion" when half a rotation away
    const farTag = far.length === 0 ? "" : far[0]!.observer ? "stereo" : "companion";
    if (canvas.dataset.sunFar !== farTag) canvas.dataset.sunFar = farTag;
    if (!on) {
      if (canvas.dataset.sunFace) canvas.dataset.sunFace = "";
      return;
    }
    const m = imageMatrix(fromSrs ? st.srsT : ALL[st.shown]!.t, v.t, st.m);
    (mesh.material.uniforms.toImage!.value as Matrix3).set(
      m[0]!,
      m[1]!,
      m[2]!,
      m[3]!,
      m[4]!,
      m[5]!,
      m[6]!,
      m[7]!,
      m[8]!,
    );
    for (let k = 0; k < far.length; k++) {
      const f = far[k]!;
      const mb = imageMatrix(f.t, v.t, k === 0 ? st.mb : st.mb2, f.observer);
      const u = mesh.material.uniforms[k === 0 ? "toBack" : "toBack2"]!;
      (u.value as Matrix3).set(mb[0]!, mb[1]!, mb[2]!, mb[3]!, mb[4]!, mb[5]!, mb[6]!, mb[7]!, mb[8]!);
    }
    // how squarely the camera looks at the imaged hemisphere: the cosine between the camera's direction from the
    // Sun and the image centre now (for tests and the panel)
    const face = (-(m[6]! * st.rel[0]! + m[7]! * st.rel[1]! + m[8]! * st.rel[2]!) / d).toFixed(1);
    if (canvas.dataset.sunFace !== face) canvas.dataset.sunFace = face;
    mesh.position.set(st.rel[0]!, st.rel[1]!, st.rel[2]!);
    mesh.scale.setScalar(r * 1.002);
  }, PRIORITY.objects);

  return <primitive object={mesh} />;
}
