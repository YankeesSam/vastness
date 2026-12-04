import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Color, Mesh, PerspectiveCamera, ShaderMaterial, SphereGeometry, SRGBColorSpace } from "three";
import { viewStore } from "../../app/store/view";
import { pixelRadius } from "../../core/labels/declutter";
import { LIMB_U, neighbourById, neighbourRadiusKm } from "../../core/neighbours";
import { colourFromTemperature } from "../../core/sky/stars";
import type { BodyFrame } from "../bodies/Bodies";
import { SCENE_OBJECTS } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-144 (VN-EXT-032): each neighbour star with a measured diameter drawn, once the camera is near enough for it to be
// more than a pixel across, as a sphere of its true radius, in the colour of a blackbody at its effective temperature
// (src/core/sky/stars.ts), with linear limb darkening (src/core/neighbours.ts, mirrored in the shader). Self-luminous:
// no lighting. Placed at its float64 world position minus the camera's (ADR-0004). The canvas carries
// data-star-spheres with the names of the spheres drawn.

/** A sphere smaller than this radius on screen, px, is left to its ring. */
const MIN_RADIUS_PX = 0.7;

/** Whether a star of this radius (km; NaN for none) this far from the camera is drawn as a sphere. */
export function sphereShown(radiusKm: number, distanceKm: number, fovRad: number, heightPx: number): boolean {
  return radiusKm > 0 && pixelRadius(radiusKm, distanceKm, fovRad, heightPx) >= MIN_RADIUS_PX;
}

const vertex = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
uniform vec3 colour;
uniform float limbU;
varying vec3 vNormal;
varying vec3 vView;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float mu = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
  gl_FragColor = vec4(colour * (1.0 - limbU * (1.0 - mu)), 1.0);
  #include <colorspace_fragment>
}
`;

interface Item {
  i: number;
  name: string;
  radiusKm: number;
  mesh: Mesh<SphereGeometry, ShaderMaterial>;
}

export function StarSpheres({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const scratch = useMemo(() => ({ rel: new Float64Array(3), rgb: new Float64Array(3), names: "" }), []);
  const items = useMemo((): Item[] => {
    const geometry = new SphereGeometry(1, 64, 32);
    return SCENE_OBJECTS.flatMap((o, i) => {
      const star = o.kind === "star" ? neighbourById(o.id) : undefined;
      const radiusKm = star ? neighbourRadiusKm(star) : null;
      if (!star || radiusKm === null) return [];
      colourFromTemperature(star.teff?.k ?? NaN, scratch.rgb);
      const colour = new Color().setRGB(scratch.rgb[0]!, scratch.rgb[1]!, scratch.rgb[2]!, SRGBColorSpace);
      const material = new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { colour: { value: colour }, limbU: { value: LIMB_U } },
      });
      const mesh = new Mesh(geometry, material);
      mesh.name = `star:${o.name}`;
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.scale.setScalar(radiusKm);
      return [{ i, name: o.name, radiusKm, mesh }];
    });
  }, [scratch]);
  useEffect(
    () => () => {
      items[0]?.mesh.geometry.dispose();
      for (const x of items) x.mesh.material.dispose();
    },
    [items],
  );

  useFrame(() => {
    const on = viewStore.getState().layers.stars;
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    let names = "";
    for (const x of items) {
      const m = x.mesh;
      m.visible = false;
      if (!on || !frame.ok[x.i]) continue;
      toCamera(frame.world, rig.cam, scratch.rel, 3 * x.i);
      const d = Math.hypot(scratch.rel[0]!, scratch.rel[1]!, scratch.rel[2]!);
      if (!sphereShown(x.radiusKm, d, fov, size.height)) continue;
      m.position.set(scratch.rel[0]!, scratch.rel[1]!, scratch.rel[2]!);
      m.visible = true;
      names += names ? `,${x.name}` : x.name;
    }
    if (names !== scratch.names) {
      scratch.names = names;
      if (names) canvas.dataset.starSpheres = names;
      else delete canvas.dataset.starSpheres;
    }
  }, PRIORITY.objects);

  return (
    <>
      {items.map((x) => (
        <primitive key={x.i} object={x.mesh} />
      ))}
    </>
  );
}
