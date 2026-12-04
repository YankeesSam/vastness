import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  RingGeometry,
  ShaderMaterial,
  MeshBasicMaterial,
} from "three";
import { ensureSpaceWeather, spaceWeatherCache } from "../../app/assets/spaceweather";
import { CATALOG } from "../../app/catalog";
import { viewStore, useView } from "../../app/store/view";
import { VERTICAL_FOV_DEG } from "../../core/camera/presets";
import { sceneFromEcliptic } from "../../core/frames";
import { bodyToEcliptic } from "../../core/rotation";
import { AU_KM } from "../../core/constants";
import { QUALITY } from "../../core/quality";
import { heeqDirection, shellOpacity, speedClass, START_RADII, SUN_RADIUS_KM } from "../../core/spaceweather/cme";
import { arrivalsNear, cmesInFlight, flaresLit, windAt } from "../../core/spaceweather/model";
import {
  cmeCloud,
  DEFAULT_WIND_KMS,
  flareGlow,
  windParcels,
  writeCme,
  writeWind,
} from "../../core/spaceweather/particles";
import { parseSourceLocation } from "../../core/spaceweather/types";
import type { InFlight } from "../../core/spaceweather/cme";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-101 (VN-EXT-005), T-125 (VN-EXT-022): space weather in the scene. Each CME in flight is a cloud of particles
// (src/core/spaceweather/particles.ts): a bright, ragged leading edge at its front distance and a fainter flux-rope
// body behind it, within its cone from the Sun, along its DONKI direction (Stonyhurst latitude and longitude, turned into
// the scene with the IAU solar pole and the Sun-Earth line, src/core/spaceweather/cme.ts) at its half-angle,
// coloured by speed class, its brightness from the CDAW mass (a default when unknown); all clouds are one point draw.
// The ambient solar wind streams out along the Parker spiral at the L1 speed where SWPC measured it (a typical 400
// km/s otherwise). Flares brighten and fade at their source on the Sun; predicted (amber) and measured (red) arrivals ring Earth and the spacecraft DONKI names. All meshes come
// from fixed pools made once; per frame only positions, scales and uniforms change. The layer is off by default
// and its data is fetched the first time it is turned on.

const MAX_SHELLS = 24;
const CME_SEED = 20240510;
const WIND_SEED = 1958;
const WIND_STREAMS = 36;
/** The wind is drawn out to here (past Mars; CMEs are followed to 2 AU too). */
const WIND_REACH_AU = 2;
const CME_POINT_PX = 3;
/** Points do not overlap like a surface: the clouds are drawn brighter than the old shells to read as well. */
const CME_GAIN = 2.5;
const WIND_POINT_PX = 1.5;
const WIND_ALPHA = 0.35;
const WIND_RGB = [0.55, 0.7, 1] as const;
const FLARE_RGB = new Color(1, 0.95, 0.75);
const MAX_FLARES = 8;
const MAX_RINGS = 12;
const SUN = 0;
const EARTH = objectIndex(399);
const FOV = (VERTICAL_FOV_DEG * Math.PI) / 180;

/** DONKI place names to scene object indices (catalog names; "Earth" and the planets included). */
const PLACES = new Map(CATALOG.objects.map((o) => [o.name.toLowerCase(), objectIndex(o.id)]));

// T-125 (VN-EXT-022): CME clouds and the solar wind as additive points, km from the Sun's centre (the Points sits
// at the Sun's camera-relative place); each point's colour comes premultiplied by its brightness.
const pointVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float glow;
attribute vec3 tint;
uniform float size;
varying vec3 vC;
void main() {
  vC = tint * glow;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size;
  #include <logdepthbuf_vertex>
}
`;

const pointFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform float opacity;
varying vec3 vC;
void main() {
  #include <logdepthbuf_fragment>
  float a = opacity * (1.0 - smoothstep(0.15, 0.5, length(gl_PointCoord - 0.5)));
  gl_FragColor = vec4(vC * a, a * max(vC.r, max(vC.g, vC.b)));
  #include <colorspace_fragment>
}
`;

function pointCloud(n: number, name: string): Points<BufferGeometry, ShaderMaterial> {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(3 * n), 3));
  g.setAttribute("glow", new BufferAttribute(new Float32Array(n), 1));
  g.setAttribute("tint", new BufferAttribute(new Float32Array(3 * n), 3));
  g.setDrawRange(0, 0);
  const p = new Points(
    g,
    new ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      uniforms: { size: { value: 2 }, opacity: { value: 1 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  p.name = name;
  p.frustumCulled = false;
  p.renderOrder = 8;
  p.visible = false;
  return p;
}

const glowFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  float x = length(vUv);
  float a = clamp(1.0 - x, 0.0, 1.0);
  a = a * a;
  gl_FragColor = vec4(color * a, a);
  #include <colorspace_fragment>
}
`;
const glowVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

interface Pools {
  group: Group;
  /** All CME clouds in one draw (T-125): MAX_SHELLS slots of `perCme` points. */
  clouds: Points<BufferGeometry, ShaderMaterial>;
  cloudParams: Float32Array;
  perCme: number;
  wind: Points<BufferGeometry, ShaderMaterial>;
  windParams: Float32Array;
  flares: Mesh<PlaneGeometry, ShaderMaterial>[];
  rings: Mesh<RingGeometry, MeshBasicMaterial>[];
  dispose(): void;
}

function makePools(perCme: number, windCount: number): Pools {
  const group = new Group();
  group.name = "space-weather";
  group.visible = false;
  const clouds = pointCloud(MAX_SHELLS * perCme, "cme-clouds");
  group.add(clouds);
  const wind = pointCloud(windCount, "solar-wind");
  wind.renderOrder = 7;
  const tint = wind.geometry.getAttribute("tint") as BufferAttribute;
  for (let i = 0; i < windCount; i++) tint.setXYZ(i, WIND_RGB[0], WIND_RGB[1], WIND_RGB[2]);
  wind.geometry.setDrawRange(0, windCount);
  group.add(wind);
  const plane = new PlaneGeometry(2, 2);
  const flares = Array.from({ length: MAX_FLARES }, () => {
    const m = new Mesh(
      plane,
      new ShaderMaterial({
        vertexShader: glowVertex,
        fragmentShader: glowFragment,
        uniforms: { color: { value: new Color(1, 0.95, 0.75) } },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    m.name = "flare";
    m.frustumCulled = false;
    m.renderOrder = 11;
    m.visible = false;
    group.add(m);
    return m;
  });
  const ring = new RingGeometry(0.8, 1, 48);
  const rings = Array.from({ length: MAX_RINGS }, () => {
    const m = new Mesh(
      ring,
      new MeshBasicMaterial({ color: 0xffb020, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }),
    );
    m.name = "arrival";
    m.frustumCulled = false;
    m.renderOrder = 12;
    m.visible = false;
    group.add(m);
    return m;
  });
  return {
    group,
    clouds,
    cloudParams: cmeCloud(perCme, CME_SEED),
    perCme,
    wind,
    windParams: windParcels(windCount, WIND_STREAMS, WIND_SEED),
    flares,
    rings,
    dispose() {
      for (const p of [clouds, wind]) {
        p.geometry.dispose();
        p.material.dispose();
      }
      plane.dispose();
      ring.dispose();
      for (const m of [...flares, ...rings]) m.material.dispose();
    },
  };
}

const PREDICTED = new Color(0xffb020);
const MEASURED = new Color(0xff4040);

export function Storms({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const gl = useThree((s) => s.gl);
  const on = useView((s) => s.layers.spaceweather);
  const [, setLoaded] = useState(false);
  const quality = useView((s) => QUALITY[s.quality]);
  const pools = useMemo(
    () => makePools(quality.cmeParticles, quality.windParcels),
    [quality.cmeParticles, quality.windParcels],
  );
  useEffect(() => () => pools.dispose(), [pools]);
  useEffect(() => {
    if (!on || spaceWeatherCache.current) return;
    let live = true;
    ensureSpaceWeather()
      .then(() => live && setLoaded(true))
      .catch((e: unknown) => console.error("space weather:", e));
    return () => {
      live = false;
    };
  }, [on]);

  const s = useMemo(
    () => ({
      list: [] as InFlight[],
      m: new Float64Array(9),
      poleEcl: new Float64Array(3),
      pole: new Float64Array(3),
      earth: new Float64Array(3),
      dir: new Float64Array(3),
      rel: new Float64Array(3),
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const sw = spaceWeatherCache.current;
    const visible = st.layers.spaceweather && sw !== null && frame.ok[SUN] === 1 && frame.ok[EARTH] === 1;
    pools.group.visible = visible;
    const shown = { cmes: 0, flares: 0, arrivals: 0 };
    let windTag = "";
    if (visible) {
      // the HEEQ axes at this time: the IAU solar pole and the Sun-Earth line, in the scene frame
      bodyToEcliptic(10, st.t, s.m);
      s.poleEcl[0] = s.m[2]!;
      s.poleEcl[1] = s.m[5]!;
      s.poleEcl[2] = s.m[8]!;
      sceneFromEcliptic(s.poleEcl, s.pole);
      for (let k = 0; k < 3; k++) s.earth[k] = frame.truth[3 * EARTH + k]! - frame.truth[3 * SUN + k]!;
      toCamera(frame.world, rig.cam, s.rel, 3 * SUN);
      const sunX = s.rel[0]!;
      const sunY = s.rel[1]!;
      const sunZ = s.rel[2]!;
      const pxKm = (d: number) => (2 * d * Math.tan(FOV / 2)) / Math.max(1, size.height);

      cmesInFlight(sw, st.t, s.list);
      // the newest first when there are more than the pool holds; all clouds in one draw
      const first = Math.max(0, s.list.length - MAX_SHELLS);
      const cpos = pools.clouds.geometry.getAttribute("position") as BufferAttribute;
      const cglow = pools.clouds.geometry.getAttribute("glow") as BufferAttribute;
      const ctint = pools.clouds.geometry.getAttribute("tint") as BufferAttribute;
      const per = pools.perCme;
      // turbulence advances with simulation time, so a still frame is repeatable
      const phase = (st.t / 7200) % (2 * Math.PI * 1000);
      let o = 0;
      for (let i = first; i < s.list.length; i++) {
        const f = s.list[i]!;
        const c = sw.cmes[f.index]!;
        heeqDirection(c.lat, c.lon, s.pole, s.earth, s.dir);
        const from = o;
        o = writeCme(
          pools.cloudParams,
          per,
          s.dir,
          Math.min(89, Math.max(2, c.halfAngle)) * (Math.PI / 180),
          f.rKm,
          shellOpacity(c.cdaw?.mass ?? null, f.rKm),
          phase + f.index,
          f.index * 2.399963,
          cpos.array as Float32Array,
          cglow.array as Float32Array,
          o,
        );
        const rgb = speedClass(c.speed, c.type).rgb;
        for (let k = from; k < o; k++) ctint.setXYZ(k, rgb[0], rgb[1], rgb[2]);
        shown.cmes++;
      }
      pools.clouds.geometry.setDrawRange(0, o);
      pools.clouds.visible = o > 0;
      if (o > 0) {
        cpos.needsUpdate = true;
        cglow.needsUpdate = true;
        ctint.needsUpdate = true;
        pools.clouds.position.set(sunX, sunY, sunZ);
        pools.clouds.material.uniforms.size!.value = CME_POINT_PX * gl.getPixelRatio();
        pools.clouds.material.uniforms.opacity!.value = CME_GAIN;
      }

      // the ambient solar wind at the L1 speed when measured, else a typical slow wind
      const w = windAt(sw, st.t);
      const speed = w?.speed ?? DEFAULT_WIND_KMS;
      writeWind(
        pools.windParams,
        pools.windParams.length / 3,
        st.t,
        speed,
        START_RADII * SUN_RADIUS_KM,
        WIND_REACH_AU * AU_KM,
        (pools.wind.geometry.getAttribute("position") as BufferAttribute).array as Float32Array,
        (pools.wind.geometry.getAttribute("glow") as BufferAttribute).array as Float32Array,
      );
      pools.wind.geometry.getAttribute("position").needsUpdate = true;
      pools.wind.geometry.getAttribute("glow").needsUpdate = true;
      pools.wind.position.set(sunX, sunY, sunZ);
      pools.wind.material.uniforms.size!.value = WIND_POINT_PX * gl.getPixelRatio();
      pools.wind.material.uniforms.opacity!.value = WIND_ALPHA;
      pools.wind.visible = true;
      windTag = `${Math.round(speed)},${w?.speed != null ? "L1" : "typical"}`;

      const lit = flaresLit(sw, st.t);
      const sunR = frame.radius[SUN]!;
      for (let i = 0; i < MAX_FLARES; i++) {
        const mesh = pools.flares[i]!;
        const fl = lit[i];
        const at = fl ? parseSourceLocation(fl.source) : null;
        if (!at) {
          mesh.visible = false;
          continue;
        }
        heeqDirection(at.lat, at.lon, s.pole, s.earth, s.dir);
        const x = sunX + s.dir[0]! * sunR * 1.01;
        const y = sunY + s.dir[1]! * sunR * 1.01;
        const z = sunZ + s.dir[2]! * sunR * 1.01;
        mesh.position.set(x, y, z);
        mesh.quaternion.copy(camera.quaternion);
        // T-125: a brief brightening, its light curve from the begin time and the GOES class
        const g = flareGlow(fl!.class, st.t - fl!.t);
        (mesh.material.uniforms.color!.value as Color).copy(FLARE_RGB).multiplyScalar(g);
        mesh.scale.setScalar(Math.max(0.12 * sunR, 6 * pxKm(Math.hypot(x, y, z))) * (0.5 + g));
        mesh.visible = g > 0.01;
        if (mesh.visible) shown.flares++;
      }

      const near = arrivalsNear(sw, st.t);
      let r = 0;
      for (const a of near) {
        if (r >= MAX_RINGS) break;
        const idx = PLACES.get(a.location.toLowerCase());
        if (idx === undefined || idx < 0 || frame.ok[idx] !== 1) continue;
        const mesh = pools.rings[r++]!;
        toCamera(frame.world, rig.cam, s.rel, 3 * idx);
        const d = Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        mesh.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        mesh.quaternion.copy(camera.quaternion);
        // measured rings a little larger, so both show when they coincide
        mesh.scale.setScalar(Math.max(frame.radius[idx]! * 1.6, (a.kind === "measured" ? 16 : 12) * pxKm(d)));
        mesh.material.color.copy(a.kind === "measured" ? MEASURED : PREDICTED);
        mesh.visible = true;
        shown.arrivals++;
      }
      for (; r < MAX_RINGS; r++) pools.rings[r]!.visible = false;
    }
    // For e2e specs: what the layer draws now.
    const tag = visible ? `${shown.cmes},${shown.flares},${shown.arrivals}` : "";
    if (canvas.dataset.spaceWeather !== tag) canvas.dataset.spaceWeather = tag;
    if (!visible) windTag = "";
    if (canvas.dataset.solarWind !== windTag) canvas.dataset.solarWind = windTag;
  }, PRIORITY.objects);

  return <primitive object={pools.group} />;
}
