import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  MeshBasicMaterial,
  SphereGeometry,
  Vector3,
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
  billboardRoll,
  cmeBubble,
  DEFAULT_WIND_KMS,
  flareGlow,
  windParcels,
  writeWindStreaks,
} from "../../core/spaceweather/particles";
import { parseSourceLocation } from "../../core/spaceweather/types";
import type { InFlight } from "../../core/spaceweather/cme";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-101 (VN-EXT-005), T-125, T-205, T-206 (VN-EXT-022): space weather in the scene, each kind of event with a look of
// its own. A CME in flight is a glowing bubble (src/core/spaceweather/particles.ts cmeBubble: its front at the front
// distance, its sides on its cone, along its DONKI direction, Stonyhurst latitude and longitude turned into the scene
// with the IAU solar pole and the Sun-Earth line, src/core/spaceweather/cme.ts), shaded as a coronagraph sees a shell
// of scattered light: brightest where the line of sight grazes it, with a turbulent, brighter leading front and a
// fainter body that opens toward the Sun; tinted by speed class, its brightness from the CDAW mass (a default when
// unknown), thinning as it grows. The ambient solar wind is faint streaks streaming out along the Parker spiral at
// the L1 speed where SWPC measured it (a typical 400 km/s otherwise). A flare is a flash at its source with an arcade
// of glowing loops standing up from the surface, brightening and fading with its light curve. Predicted (amber) and
// measured (red) arrivals ring Earth and the spacecraft DONKI names. All meshes come from fixed pools made once; per
// frame only positions, scales and uniforms change. The layer is off by default and its data is fetched the first
// time it is turned on.

const MAX_SHELLS = 24;
const WIND_SEED = 1958;
const WIND_STREAMS = 36;
/** The wind is drawn out to here (past Mars; CMEs are followed to 2 AU too). */
const WIND_REACH_AU = 2;
/** Length of a wind streak, km: about 2.5 hours of travel at 400 km/s. */
const WIND_STREAK_KM = 0.025 * AU_KM;
const WIND_ALPHA = 0.16;
const WIND_RGB = new Color(0.55, 0.72, 1);
/** Overall brightness of the CME bubbles (shellOpacity gives each one's share). */
const CME_GAIN = 1.1;
/** The bubbles' light: white (Thomson-scattered sunlight) leaning this far toward the speed class colour. */
const CME_TINT = 0.55;
const FLARE_RGB = new Color(1, 0.95, 0.75);
const MAX_FLARES = 8;
const MAX_RINGS = 12;
const SUN = 0;
const EARTH = objectIndex(399);
const FOV = (VERTICAL_FOV_DEG * Math.PI) / 180;
const Z_AXIS = new Vector3(0, 0, 1);

/** DONKI place names to scene object indices (catalog names; "Earth" and the planets included). */
const PLACES = new Map(CATALOG.objects.map((o) => [o.name.toLowerCase(), objectIndex(o.id)]));

// T-205: a CME bubble, a unit sphere whose local +z is the CME's direction. Value noise, domain-warped, made the
// front ragged; `phase` (simulation time) moves it, so a still frame is repeatable; `seed` keeps CMEs apart.
const bubbleVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vV;
void main() {
  vLocal = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const bubbleFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 tint;
uniform float opacity;
uniform float phase;
uniform float seed;
varying vec3 vLocal;
varying vec3 vN;
varying vec3 vV;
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
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * noise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}
void main() {
  #include <logdepthbuf_fragment>
  float ndv = abs(dot(normalize(vN), normalize(vV)));
  // limb-brightened: a thin shell is seen through most material where the line of sight grazes it
  float rim = pow(1.0 - ndv, 3.0);
  vec3 q = vLocal * 3.2 + vec3(seed, seed * 1.7, phase);
  float turb = fbm(q + 1.8 * fbm(q * 1.6 + 3.1));
  // filaments: the turbulence sharpened into bright strands over a dim fill
  float strands = pow(clamp(turb * 1.6 - 0.25, 0.0, 1.0), 2.5);
  float lead = smoothstep(-0.2, 0.95, vLocal.z);
  float front = smoothstep(0.5, 1.0, vLocal.z);
  float a = opacity * (0.03 + rim) * (0.1 + 0.9 * lead) * (0.15 + 1.8 * strands) * (1.0 + 2.0 * front * strands);
  // open toward the Sun, where the flux rope's legs would be
  a *= smoothstep(-1.0, -0.35, vLocal.z);
  vec3 col = mix(vec3(1.0, 0.97, 0.92), tint, ${CME_TINT.toFixed(2)});
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}
`;

// T-206: wind streaks, a line per parcel from its head (its brightness) to its dark tail.
const streakVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute float glow;
varying float vG;
void main() {
  vG = glow;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

const streakFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float opacity;
varying float vG;
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4(color, opacity * vG);
  #include <colorspace_fragment>
}
`;

// T-206: a flare on a quad that faces the camera with its +y turned to the Sun's radial on screen: a white-hot
// flash at the source, a halo, an arcade of loops standing on the surface, and faint rays; all scaled by its light
// curve (\`g\`, flareGlow).
const flareFragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
uniform float g;
uniform float seed;
varying vec2 vUv;
void main() {
  #include <logdepthbuf_fragment>
  vec2 p = vUv;
  float r = length(p);
  float core = exp(-r * r * 60.0);
  float halo = 0.3 * exp(-r * 5.0);
  float loops = 0.0;
  for (int k = 0; k < 4; k++) {
    float rx = 0.14 + 0.09 * float(k);
    vec2 e = p / vec2(rx, rx * 1.3);
    float d = abs(length(e) - 1.0) * rx;
    loops += exp(-d * d * 3000.0) * (1.0 - 0.18 * float(k));
  }
  loops *= smoothstep(-0.02, 0.06, p.y);
  float ang = atan(p.y, p.x);
  float rays = 0.35 * pow(abs(cos(ang * 3.0 + seed)), 80.0) * exp(-r * 3.5);
  float a = min(1.0, g * 1.6) * (1.6 * core + halo + 0.9 * loops + rays) * smoothstep(1.0, 0.7, r);
  vec3 col = mix(vec3(1.0, 0.5, 0.12), color, clamp(2.0 * core + halo, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
  #include <colorspace_fragment>
}
`;
const flareVertex = /* glsl */ `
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
  /** T-205: one bubble per CME in flight, up to MAX_SHELLS. */
  bubbles: Mesh<SphereGeometry, ShaderMaterial>[];
  wind: LineSegments<BufferGeometry, ShaderMaterial>;
  windParams: Float32Array;
  flares: Mesh<PlaneGeometry, ShaderMaterial>[];
  rings: Mesh<RingGeometry, MeshBasicMaterial>[];
  dispose(): void;
}

function makePools(segments: number, windCount: number): Pools {
  const group = new Group();
  group.name = "space-weather";
  group.visible = false;
  const sphere = new SphereGeometry(1, segments, Math.max(8, segments >> 1));
  const bubbles = Array.from({ length: MAX_SHELLS }, (_, i) => {
    const m = new Mesh(
      sphere,
      new ShaderMaterial({
        vertexShader: bubbleVertex,
        fragmentShader: bubbleFragment,
        uniforms: {
          tint: { value: new Color(1, 1, 1) },
          opacity: { value: 0 },
          phase: { value: 0 },
          seed: { value: i * 7.31 },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      }),
    );
    m.name = "cme";
    m.frustumCulled = false;
    m.renderOrder = 8;
    m.visible = false;
    group.add(m);
    return m;
  });
  const wg = new BufferGeometry();
  wg.setAttribute("position", new BufferAttribute(new Float32Array(6 * windCount), 3));
  wg.setAttribute("glow", new BufferAttribute(new Float32Array(2 * windCount), 1));
  const wind = new LineSegments(
    wg,
    new ShaderMaterial({
      vertexShader: streakVertex,
      fragmentShader: streakFragment,
      uniforms: { color: { value: WIND_RGB }, opacity: { value: WIND_ALPHA } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  wind.name = "solar-wind";
  wind.frustumCulled = false;
  wind.renderOrder = 7;
  wind.visible = false;
  group.add(wind);
  const plane = new PlaneGeometry(2, 2);
  const flares = Array.from({ length: MAX_FLARES }, (_, i) => {
    const m = new Mesh(
      plane,
      new ShaderMaterial({
        vertexShader: flareVertex,
        fragmentShader: flareFragment,
        uniforms: { color: { value: FLARE_RGB.clone() }, g: { value: 0 }, seed: { value: i * 1.37 } },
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
    bubbles,
    wind,
    windParams: windParcels(windCount, WIND_STREAMS, WIND_SEED),
    flares,
    rings,
    dispose() {
      sphere.dispose();
      wg.dispose();
      wind.material.dispose();
      plane.dispose();
      ring.dispose();
      for (const m of [...bubbles, ...flares]) m.material.dispose();
      for (const m of rings) m.material.dispose();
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
  const on = useView((s) => s.layers.spaceweather);
  const [, setLoaded] = useState(false);
  const quality = useView((s) => QUALITY[s.quality]);
  const pools = useMemo(
    () => makePools(quality.cmeSegments, quality.windParcels),
    [quality.cmeSegments, quality.windParcels],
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
      v: new Vector3(),
      q: new Quaternion(),
      roll: new Quaternion(),
      right: new Float64Array(3),
      up: new Float64Array(3),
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
      // the newest first when there are more than the pool holds
      const first = Math.max(0, s.list.length - MAX_SHELLS);
      // turbulence advances with simulation time, so a still frame is repeatable
      const phase = (st.t / 21600) % 1000;
      let b = 0;
      for (let i = first; i < s.list.length; i++) {
        const f = s.list[i]!;
        const c = sw.cmes[f.index]!;
        heeqDirection(c.lat, c.lon, s.pole, s.earth, s.dir);
        const half = Math.min(89, Math.max(2, c.halfAngle)) * (Math.PI / 180);
        const bub = cmeBubble(f.rKm, half);
        const mesh = pools.bubbles[b++]!;
        mesh.position.set(
          sunX + s.dir[0]! * bub.centreKm,
          sunY + s.dir[1]! * bub.centreKm,
          sunZ + s.dir[2]! * bub.centreKm,
        );
        mesh.quaternion.setFromUnitVectors(Z_AXIS, s.v.set(s.dir[0]!, s.dir[1]!, s.dir[2]!));
        mesh.scale.setScalar(bub.radiusKm);
        const u = mesh.material.uniforms;
        const rgb = speedClass(c.speed, c.type).rgb;
        (u.tint!.value as Color).setRGB(rgb[0], rgb[1], rgb[2]);
        u.opacity!.value = CME_GAIN * shellOpacity(c.cdaw?.mass ?? null, f.rKm);
        u.phase!.value = phase;
        u.seed!.value = (f.index * 2.399963) % 97;
        mesh.visible = true;
        shown.cmes++;
      }
      for (; b < MAX_SHELLS; b++) pools.bubbles[b]!.visible = false;

      // the ambient solar wind at the L1 speed when measured, else a typical slow wind
      const w = windAt(sw, st.t);
      const speed = w?.speed ?? DEFAULT_WIND_KMS;
      const wpos = pools.wind.geometry.getAttribute("position") as BufferAttribute;
      const wglow = pools.wind.geometry.getAttribute("glow") as BufferAttribute;
      writeWindStreaks(
        pools.windParams,
        pools.windParams.length / 3,
        st.t,
        speed,
        START_RADII * SUN_RADIUS_KM,
        WIND_REACH_AU * AU_KM,
        WIND_STREAK_KM,
        wpos.array as Float32Array,
        wglow.array as Float32Array,
      );
      wpos.needsUpdate = true;
      wglow.needsUpdate = true;
      pools.wind.position.set(sunX, sunY, sunZ);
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
        // T-206: face the camera, the loops standing up along the Sun's radial as seen on screen
        const e = camera.matrixWorld.elements;
        s.right[0] = e[0]!;
        s.right[1] = e[1]!;
        s.right[2] = e[2]!;
        s.up[0] = e[4]!;
        s.up[1] = e[5]!;
        s.up[2] = e[6]!;
        s.roll.setFromAxisAngle(Z_AXIS, billboardRoll(s.dir, s.right, s.up));
        mesh.quaternion.copy(camera.quaternion).multiply(s.roll);
        // a brief brightening, its light curve from the begin time and the GOES class
        const g = flareGlow(fl!.class, st.t - fl!.t);
        mesh.material.uniforms.g!.value = g;
        mesh.scale.setScalar(Math.max(0.4 * sunR, 28 * pxKm(Math.hypot(x, y, z))) * (0.7 + 0.5 * g));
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
