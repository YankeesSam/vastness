import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, Points, ShaderMaterial } from "three";
import { loadUncertainty } from "../../app/assets/neo";
import { useView, viewStore } from "../../app/store/view";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { parseUtc } from "../../core/time/scales";
import { cloudOffsets, sampleOrbits, type OrbitCloud, type UncertaintyFile } from "../../core/uncertainty";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-278 (VN-SCN-026): the orbit uncertainty clouds. Around each comet, Apophis and the interstellar objects, points at
// true scale where it could be instead, each on an orbit drawn from its JPL covariance (core/uncertainty.ts). A cloud
// hangs on its object's drawn place and is not drawn where it would be smaller than a pixel or so, or past a close
// planet pass. The canvas carries data-uncertainty: clouds drawn, and the camera target's root-mean-square spread, km.

const SAMPLES = 300;
const SIZE_PX = 2.5;
/** Drawn from this ratio of spread to camera distance up: about a pixel. */
const MIN_ANGLE = 1e-3;
/** A cloud too small to draw is worked out again only after this much simulation time, s. */
const STALE_S = 10 * 86400;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float size;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  #include <logdepthbuf_vertex>
}
`;

const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 colour;
void main() {
  #include <logdepthbuf_fragment>
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  gl_FragColor = vec4(colour, 0.7);
  #include <colorspace_fragment>
}
`;

interface Cloud {
  id: number;
  index: number;
  orbits: OrbitCloud;
  from: number;
  until: number;
  points: Points<BufferGeometry, ShaderMaterial>;
  /** The time the points are for (NaN: none yet) and their root-mean-square offset, km. */
  t: number;
  rms: number;
}

function build(f: UncertaintyFile, material: ShaderMaterial): Cloud[] {
  const day = (d: string) => parseUtc(`${d}T00:00:00Z`);
  return f.objects.flatMap((o) => {
    const index = objectIndex(o.id);
    if (index < 0) return [];
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(3 * SAMPLES), 3).setUsage(DynamicDrawUsage));
    const points = new Points(g, material);
    points.name = `uncertainty-${o.id}`;
    points.frustumCulled = false;
    return {
      id: o.id,
      index,
      orbits: sampleOrbits(o, SAMPLES),
      from: o.from ? day(o.from) : -Infinity,
      until: o.until ? day(o.until) : Infinity,
      points,
      t: NaN,
      rms: 0,
    };
  });
}

export function UncertaintyClouds({ eph, frame }: { eph: Ephemeris | null; frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  const on = useView((s) => s.layers.uncertainty);
  const [file, setFile] = useState<UncertaintyFile | null>(null);
  useEffect(() => {
    if (!on || file) return;
    let live = true;
    loadUncertainty()
      .then((f) => {
        if (live) setFile(f);
      })
      .catch((e: unknown) => console.error("uncertainty:", e));
    return () => {
      live = false;
    };
  }, [on, file]);
  const x = useMemo(() => {
    const material = new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { size: { value: SIZE_PX }, colour: { value: new Color("#ffc46b") } },
      transparent: true,
      depthWrite: false,
    });
    const clouds = file ? build(file, material) : [];
    const group = new Group();
    group.name = "uncertainty";
    for (const c of clouds) group.add(c.points);
    return { material, clouds, group };
  }, [file]);
  useEffect(() => {
    invalidate(); // rendering on demand: draw the loaded clouds
    return () => {
      for (const c of x.clouds) c.points.geometry.dispose();
      x.material.dispose();
    };
  }, [x, invalidate]);
  const s = useMemo(
    () => ({ rel: new Float64Array(3), state: new Float64Array(6), offsets: new Float64Array(3 * SAMPLES) }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    x.group.visible = st.layers.uncertainty && eph !== null;
    let tag = "";
    if (x.group.visible && x.clouds.length > 0) {
      let drawn = 0;
      let target = 0;
      x.material.uniforms.size!.value = SIZE_PX * dpr;
      for (const c of x.clouds) {
        c.points.visible = false;
        if (frame.ok[c.index] !== 1 || st.t <= c.from || st.t >= c.until) continue;
        toCamera(frame.world, rig.cam, s.rel, 3 * c.index);
        const reach = MIN_ANGLE * Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        const stale = c.t !== st.t && (c.rms >= reach || c.id === st.target || !(Math.abs(c.t - st.t) < STALE_S));
        if (stale) {
          if (eph!.state(c.id, st.t, s.state) !== "ok") continue;
          c.rms = cloudOffsets(c.orbits, st.t, s.state, s.offsets);
          c.t = st.t;
          const a = c.points.geometry.getAttribute("position") as BufferAttribute;
          const p = a.array as Float32Array;
          for (let k = 0; k < p.length; k += 3) {
            // ecliptic to scene: (x, z, -y), frames.ts
            p[k] = s.offsets[k]!;
            p[k + 1] = s.offsets[k + 2]!;
            p[k + 2] = -s.offsets[k + 1]!;
          }
          a.needsUpdate = true;
        }
        if (c.id === st.target) target = c.rms;
        if (c.rms < reach) continue;
        c.points.visible = true;
        c.points.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        drawn++;
      }
      tag = `${drawn}:${target.toPrecision(3)}`;
    }
    if ((canvas.dataset.uncertainty ?? "") !== tag) {
      if (tag) canvas.dataset.uncertainty = tag;
      else delete canvas.dataset.uncertainty;
    }
  }, PRIORITY.objects);

  return <primitive object={x.group} />;
}
