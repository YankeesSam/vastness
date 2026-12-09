import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  BackSide,
  CustomBlending,
  LinearFilter,
  Mesh,
  OneFactor,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
} from "three";
import { loadAsset } from "../../app/assets/loader";
import { useView, viewStore } from "../../app/store/view";
import type { BodyFrame } from "../bodies/Bodies";
import { useRig } from "../rig";
import { cameraFade } from "./Gaia";

// T-200 (VN-SCN-007): the optional Milky Way image (ESO/S. Brunier, CC BY 4.0; public/milkyway.webp, built by
// tools/sky/build.ts) on the sky at infinity, behind the stars. The image is an ecliptic J2000 plate carree; the
// fragment shader turns the view direction (scene frame, y up) back into ecliptic longitude and latitude and reads
// the image there, so no sphere UVs are involved and the image's frame is the one every position uses (ADR-0003).
// Like the stars it sits around the camera (the render origin), is drawn first with no depth test, adds light, is
// dimmed by its setting and fades out with the stars outside the solar system. Loaded only once the layer is on;
// the canvas carries data-milkyway="1" when it is in.

/** Radius the sky sphere is drawn at, km: inside the far plane, like the stars. */
const SKY_RADIUS_KM = 1e11;

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragment = /* glsl */ `
uniform sampler2D map;
uniform float dim;
varying vec3 vDir;
const float PI = 3.141592653589793;
void main() {
  // scene (x, y, z) = ecliptic (x, z, -y) (src/core/frames.ts): back to ecliptic
  vec3 d = normalize(vDir);
  float lon = atan(-d.z, d.x);
  float lat = asin(clamp(d.y, -1.0, 1.0));
  // the image's column i is at longitude 360 (i + 0.5) / W; its top row (v = 1, the texture unflipped) at +90
  vec2 uv = vec2(fract(lon / (2.0 * PI)), lat / PI + 0.5);
  vec3 c = texture2D(map, uv).rgb * dim;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

function skyMesh(texture: Texture): Mesh<SphereGeometry, ShaderMaterial> {
  const m = new ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { map: { value: texture }, dim: { value: 0 } },
    side: BackSide,
    // the opaque pass, before the stars (renderOrder -10); added light, so the page background shows through
    transparent: false,
    depthTest: false,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneFactor,
  });
  const mesh = new Mesh(new SphereGeometry(SKY_RADIUS_KM, 64, 32), m);
  mesh.name = "milkyway";
  mesh.frustumCulled = false;
  mesh.renderOrder = -11;
  return mesh;
}

export function MilkyWay({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const rel = useMemo(() => new Float64Array(3), []);
  const canvas = useThree((s) => s.gl.domElement);
  const on = useView((s) => s.layers.milkyway);
  const [texture, setTexture] = useState<Texture | null>(null);

  useEffect(() => {
    if (!on || texture) return;
    let live = true;
    loadAsset("milkyway.webp")
      // ImageBitmaps ignore Texture.flipY: flip while decoding, so v = 1 is the image's top row (latitude +90)
      .then((buf) => createImageBitmap(new Blob([buf], { type: "image/webp" }), { imageOrientation: "flipY" }))
      .then((bitmap) => {
        if (!live) {
          bitmap.close();
          return;
        }
        const t = new Texture(bitmap);
        t.flipY = false;
        t.colorSpace = SRGBColorSpace;
        // no mipmaps: the longitude wraps at the seam, where a mip lookup would pick the smallest level (a line)
        t.generateMipmaps = false;
        t.minFilter = LinearFilter;
        t.wrapS = RepeatWrapping;
        t.magFilter = LinearFilter;
        t.needsUpdate = true;
        setTexture(t);
      })
      .catch((err: unknown) => console.error("milkyway:", err));
    return () => {
      live = false;
    };
  }, [on, texture]);

  const mesh = useMemo(() => (texture ? skyMesh(texture) : null), [texture]);
  useEffect(() => {
    if (!mesh) return;
    canvas.dataset.milkyway = "1";
    return () => {
      delete canvas.dataset.milkyway;
      mesh.geometry.dispose();
      mesh.material.dispose();
      texture?.dispose();
    };
  }, [mesh, canvas, texture]);

  useFrame(() => {
    if (!mesh) return;
    const st = viewStore.getState();
    // VN-EXT-020: outside the solar system the Gaia neighbourhood takes over from the sky at infinity
    const dim = st.sky.milkyway * (1 - cameraFade(frame, rig.cam, rel));
    mesh.visible = st.layers.milkyway && dim > 0;
    mesh.material.uniforms.dim!.value = dim;
  });

  return mesh ? <primitive object={mesh} /> : null;
}
