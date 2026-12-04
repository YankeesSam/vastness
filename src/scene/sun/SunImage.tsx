import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Matrix3, Mesh, ShaderMaterial, SphereGeometry, SRGBColorSpace, Texture } from "three";
import sun from "../../../data/sun.json";
import { loadAsset } from "../../app/assets/loader";
import { viewStore } from "../../app/store/view";
import { VERTICAL_FOV_DEG } from "../../core/camera/presets";
import { tdbFromIso } from "../../core/spaceweather/cme";
import { imageMatrix, nearestIndex } from "../../core/spaceweather/sunimage";
import type { BodyFrame } from "../bodies/Bodies";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-104 (VN-EXT-009): the real Sun. With the space weather layer on and the Sun drawn larger than MIN_PX, the
// Helioviewer SDO/AIA 171 image nearest the time shown (data/sun.json, public/sun) lies on the Sun's sphere over the
// hemisphere that faced the observer at the image time, turned with the Sun's rotation to the time shown (T-160,
// D-031); the far side stays the plain Sun and the corona beyond the limb is not drawn. One image is held at a time and only fetched when needed; the image date is on the canvas (data-sun-image) and in
// the space weather panel.

export const SUN_IMAGES = sun.images.map((i) => ({ ...i, t: tdbFromIso(i.imageDate) }));
const TIMES = Float64Array.from(SUN_IMAGES, (i) => i.t);
/** Drawn radius (px) above which the image is shown and fetched. */
export const MIN_PX = 20;
const SUN = 0;
const FOV = (VERTICAL_FOV_DEG * Math.PI) / 180;

/** The image the scene would show at t (also for the panel). */
export function sunImageAt(t: number) {
  const i = nearestIndex(TIMES, t);
  return i < 0 ? null : SUN_IMAGES[i]!;
}

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

// T-160: each fragment's direction from the Sun's centre (scene axes, the mesh is not rotated) goes through the
// image matrix to where that surface point was in the image; the far hemisphere is left to the plain Sun, and the
// image fades out over the last few degrees before its limb, where it is foreshortened.
const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform sampler2D map;
uniform float disk;
uniform mat3 toImage;
varying vec3 vDir;
void main() {
  #include <logdepthbuf_fragment>
  vec3 q = toImage * normalize(vDir);
  if (q.z <= 0.0) discard;
  vec2 uv = 0.5 + 0.5 * disk * q.xy;
  vec4 c = texture2D(map, uv);
  gl_FragColor = vec4(c.rgb, smoothstep(0.0, 0.12, q.z));
  #include <colorspace_fragment>
}
`;

export function SunImage({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const st = useMemo(
    () => ({
      shown: -1,
      loading: -1,
      texture: null as Texture | null,
      rel: new Float64Array(3),
      m: new Float64Array(9),
    }),
    [],
  );
  const mesh = useMemo(() => {
    const m = new Mesh(
      new SphereGeometry(1, 96, 48),
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { map: { value: null }, disk: { value: 0.78 }, toImage: { value: new Matrix3() } },
        transparent: true,
        depthWrite: false,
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
    },
    [mesh, st],
  );

  const load = (i: number) => {
    st.loading = i;
    loadAsset(`sun/${SUN_IMAGES[i]!.file}`)
      .then((buf) =>
        // ImageBitmaps ignore Texture.flipY: flip while decoding (three.js maps v = 0 to the bottom row).
        createImageBitmap(new Blob([buf], { type: "image/png" }), { imageOrientation: "flipY" }),
      )
      .then((bitmap) => {
        if (st.loading !== i) {
          bitmap.close();
          return;
        }
        const t = new Texture(bitmap);
        t.flipY = false;
        t.colorSpace = SRGBColorSpace;
        t.needsUpdate = true;
        st.texture?.dispose();
        st.texture = t;
        st.shown = i;
        st.loading = -1;
        mesh.material.uniforms.map!.value = t;
        mesh.material.uniforms.disk!.value = SUN_IMAGES[i]!.diskFraction;
      })
      .catch((e: unknown) => {
        console.error("sun image:", e);
        st.loading = -1;
      });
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
      const want = nearestIndex(TIMES, v.t);
      if (want !== st.shown && want !== st.loading) load(want);
    }
    on = on && st.texture !== null;
    mesh.visible = on;
    const tag = on ? SUN_IMAGES[st.shown]!.imageDate : "";
    if (canvas.dataset.sunImage !== tag) canvas.dataset.sunImage = tag;
    if (!on) {
      if (canvas.dataset.sunFace) canvas.dataset.sunFace = "";
      return;
    }
    const img = SUN_IMAGES[st.shown]!;
    const m = imageMatrix(img.t, v.t, st.m);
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
    // how squarely the camera looks at the imaged hemisphere: the cosine between the camera's direction from the
    // Sun and the image centre now (for tests and the panel)
    const face = (-(m[6]! * st.rel[0]! + m[7]! * st.rel[1]! + m[8]! * st.rel[2]!) / d).toFixed(1);
    if (canvas.dataset.sunFace !== face) canvas.dataset.sunFace = face;
    mesh.position.set(st.rel[0]!, st.rel[1]!, st.rel[2]!);
    mesh.scale.setScalar(r * 1.002);
  }, PRIORITY.objects);

  return <primitive object={mesh} />;
}
