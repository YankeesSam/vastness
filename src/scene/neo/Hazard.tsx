import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Points,
  ShaderMaterial,
} from "three";
import { hazardCache, loadHazard } from "../../app/assets/neo";
import { useView, viewStore } from "../../app/store/view";
import { BODIES } from "../../core/constants";
import { sceneFromEcliptic } from "../../core/frames";
import { fireballSizePx, latLonUnit, scoutOrbitPath } from "../../core/neo/hazard";
import type { HazardFile } from "../../core/neo/types";
import type { BodyFrame } from "../bodies/Bodies";
import { bodyMeshMatrix } from "../bodies/orient";
import { objectIndex } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-121 (VN-EXT-019): the impact hazard layer. CNEOS fireballs as points on Earth's surface at their latitude and
// longitude, sized by estimated impact energy, turning with Earth (IAU model, VN-SCN-009) and scaled with its drawn
// radius; and the one sampled orbit Scout gives for each unconfirmed new object, as an ellipse about the Sun (Scout's
// orbits are uncertain: one of many that fit the few observations). Sentry and Scout are listed in the panel.

const SUN = 0;
const EARTH = objectIndex(399);
const EARTH_R = BODIES[399].radiusKm;
/** Fireballs sit just above the surface so Earth's own depth does not hide the near side. */
const LIFT_KM = 15;
const ORBIT_POINTS = 128;
const FIREBALL_COLOUR = [1.0, 0.62, 0.25];
const SCOUT_COLOUR = 0x7fd3ff;

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float size;
uniform float dpr;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * dpr;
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
  gl_FragColor = vec4(colour, 0.85);
  #include <colorspace_fragment>
}
`;

function build(f: HazardFile) {
  const n = f.fireballs.events.length;
  const pos = new Float32Array(3 * n);
  const size = new Float32Array(n);
  const u = new Float64Array(3);
  f.fireballs.events.forEach((e, k) => {
    latLonUnit(e.lat, e.lon, u);
    // body-fixed to Earth's mesh-local axes (x, z, -y), as orient.ts lays them out
    const r = EARTH_R + LIFT_KM;
    pos[3 * k] = r * u[0]!;
    pos[3 * k + 1] = r * u[2]!;
    pos[3 * k + 2] = -r * u[1]!;
    size[k] = fireballSizePx(e.impact_kt);
  });
  const fg = new BufferGeometry();
  fg.setAttribute("position", new BufferAttribute(pos, 3));
  fg.setAttribute("size", new BufferAttribute(size, 1));
  const fireballs = new Points(
    fg,
    new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { dpr: { value: 1 }, colour: { value: FIREBALL_COLOUR } },
      transparent: true,
      depthWrite: false,
    }),
  );
  fireballs.name = "fireballs";

  const seg: number[] = [];
  const sc = new Float64Array(3);
  let orbits = 0;
  for (const o of f.scout.objects) {
    const p = o.orbit ? scoutOrbitPath(o.orbit, ORBIT_POINTS) : null;
    if (!p) continue;
    orbits++;
    const pts: number[] = [];
    for (let k = 0; k < ORBIT_POINTS; k++) {
      sceneFromEcliptic(p.subarray(3 * k, 3 * k + 3), sc);
      pts.push(sc[0]!, sc[1]!, sc[2]!);
    }
    for (let k = 0; k < ORBIT_POINTS; k++) {
      const j = (k + 1) % ORBIT_POINTS;
      seg.push(pts[3 * k]!, pts[3 * k + 1]!, pts[3 * k + 2]!, pts[3 * j]!, pts[3 * j + 1]!, pts[3 * j + 2]!);
    }
  }
  const scout = new LineSegments(
    new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(seg), 3)),
    new LineBasicMaterial({ color: SCOUT_COLOUR, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  scout.name = "scout-orbits";
  for (const o of [fireballs, scout]) o.frustumCulled = false;
  return { fireballs, scout, nFireballs: n, nOrbits: orbits };
}

export function HazardLayer({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const dpr = useThree((s) => s.viewport.dpr);
  const on = useView((s) => s.layers.hazard);
  useEffect(() => {
    if (on) loadHazard().catch((e: unknown) => console.error("hazard:", e));
  }, [on]);
  const group = useMemo(() => {
    const g = new Group();
    g.name = "hazard";
    return g;
  }, []);
  const parts = useRef<ReturnType<typeof build> | null>(null);
  const built = useRef<HazardFile | null>(null);
  useEffect(
    () => () => {
      const p = parts.current;
      if (!p) return;
      for (const o of [p.fireballs, p.scout]) {
        o.geometry.dispose();
        o.material.dispose();
      }
    },
    [],
  );
  const s = useMemo(() => ({ rel: new Float64Array(3), turn: new Matrix4() }), []);

  useFrame(() => {
    const st = viewStore.getState();
    const f = hazardCache.current;
    if (f && built.current !== f) {
      parts.current = build(f);
      built.current = f;
      group.add(parts.current.fireballs, parts.current.scout);
    }
    const p = parts.current;
    const show = st.layers.hazard && p !== null;
    group.visible = show;
    let tag = "";
    if (show) {
      const earth = frame.ok[EARTH] === 1 && bodyMeshMatrix(399, st.t, s.turn);
      p.fireballs.visible = earth;
      if (earth) {
        toCamera(frame.world, rig.cam, s.rel, 3 * EARTH);
        p.fireballs.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        p.fireballs.quaternion.setFromRotationMatrix(s.turn);
        p.fireballs.scale.setScalar(frame.radius[EARTH]! / EARTH_R); // VN-SCL-002, as Earth's mesh
        p.fireballs.material.uniforms.dpr!.value = dpr;
      }
      const sun = frame.ok[SUN] === 1;
      p.scout.visible = sun;
      if (sun) {
        toCamera(frame.world, rig.cam, s.rel, 3 * SUN);
        p.scout.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
      }
      // For e2e specs: fireballs and Scout orbits drawn, "888:71".
      tag = `${earth ? p.nFireballs : 0}:${sun ? p.nOrbits : 0}`;
    }
    if (canvas.dataset.hazard !== tag) canvas.dataset.hazard = tag;
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
