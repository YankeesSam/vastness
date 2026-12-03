import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Sprite,
  SpriteMaterial,
} from "three";
import { CATALOG_BY_ID } from "../../app/catalog";
import { viewStore } from "../../app/store/view";
import { BODIES } from "../../core/constants";
import { activity, comaRadiusKm, distanceAu, dustTail, ionTailDirection } from "../../core/comets/tail";
import { pixelRadius } from "../../core/labels/declutter";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import type { BodyFrame } from "../bodies/Bodies";
import { SCENE_OBJECTS } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-107 (VN-EXT-015): comet tails with the comets layer. Per comet a straight ion tail along the solar wind relative
// to the comet (blue) and a fan of dust syndynes (beta 0.25, 0.5 and 1: heavier grains lag more) curving behind the
// orbit (the comet's colour). Lengths and brightness follow core/comets/tail.ts: the ion tail and the opacity scale
// with activity (1/r^2, none beyond 5 au); the dust tail's length follows radiation pressure, also 1/r^2. All comets
// share one LineSegments draw call; offsets are computed in float64 and only the camera-relative result goes to the
// GPU (ADR-0004). Illustrative: tails are drawn from a model, not observed.
// T-124 (D-015): each active comet also has a coma, a camera-facing glow of radius comaRadiusKm (core/comets/tail.ts)
// around the nucleus; it fades out as the camera goes inside it, so the nucleus (bodies/Small.tsx) stays visible.

/** Ion tail length at 1 au (activity 1), km; real ion tails run 10 to 100 million km. */
export const ION_TAIL_KM_AT_1AU = 3e7;
/** Ion tail length never exceeds this, km (activity is capped at 4, inside 0.5 au). */
const ACTIVITY_CAP = 4;
/** Age of the oldest drawn dust, s. */
const DUST_AGE_S = 30 * 86400;
const DUST_BETAS = [0.25, 0.5, 1] as const;
/** Points per tail polyline. */
const N = 16;
const TAILS = 1 + DUST_BETAS.length;
const SEGMENTS = TAILS * (N - 1);
const ION_COLOUR = new Color("#8fc8ff");
const MU_SUN = BODIES[10].gmKm3S2;

/** The coma fades from full at this many coma radii from the camera to none at COMA_FADE_IN. */
const COMA_FADE_OUT = 1.5;
const COMA_FADE_IN = 0.3;
const COMA_OPACITY = 0.55;
/** A coma smaller than this on screen, px, is not drawn. */
const COMA_MIN_PX = 1;

/** A radial glow, bright at the centre and falling off as exp(-4 r^2), 64 px square, alpha only. */
function comaTexture(): DataTexture {
  const n = 64;
  const data = new Uint8Array(4 * n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (2 * x + 1) / n - 1;
      const v = (2 * y + 1) / n - 1;
      const r2 = u * u + v * v;
      const a = r2 >= 1 ? 0 : Math.exp(-4 * r2) * (1 - r2);
      const k = 4 * (y * n + x);
      data[k] = 255;
      data[k + 1] = 255;
      data[k + 2] = 255;
      data[k + 3] = Math.round(255 * a);
    }
  const t = new DataTexture(data, n, n);
  t.needsUpdate = true;
  return t;
}

const COMETS = SCENE_OBJECTS.map((o, i) => ({ ...o, i })).filter((o) => o.kind === "comet");

export function CometTails({ eph, frame }: { eph: Ephemeris | null; frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((t) => t.gl.domElement);
  const camera = useThree((t) => t.camera);
  const size = useThree((t) => t.size);
  const comae = useMemo(() => {
    const map = comaTexture();
    const sprites = COMETS.map((c) => {
      const material = new SpriteMaterial({
        map,
        color: CATALOG_BY_ID.get(c.id)?.colour ?? "#ffffff",
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      });
      const sprite = new Sprite(material);
      sprite.name = `${c.name} coma`;
      sprite.visible = false;
      sprite.frustumCulled = false;
      sprite.renderOrder = 5;
      return sprite;
    });
    return { map, sprites };
  }, []);
  useEffect(
    () => () => {
      comae.map.dispose();
      for (const x of comae.sprites) x.material.dispose();
    },
    [comae],
  );
  const lines = useMemo(() => {
    const geometry = new BufferGeometry();
    const verts = COMETS.length * SEGMENTS * 2;
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(3 * verts), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(4 * verts), 4));
    geometry.setDrawRange(0, 0);
    const material = new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false });
    const l = new LineSegments(geometry, material);
    l.name = "comet-tails";
    l.frustumCulled = false;
    l.visible = false;
    l.renderOrder = 5;
    return l;
  }, []);
  useEffect(
    () => () => {
      lines.geometry.dispose();
      lines.material.dispose();
    },
    [lines],
  );
  const s = useMemo(
    () => ({
      state: new Float64Array(6),
      ion: new Float64Array(3),
      ecl: new Float64Array(3),
      sc: new Float64Array(3),
      base: new Float64Array(3),
      poly: new Float64Array(3 * N),
      colours: COMETS.map((c) => new Color(CATALOG_BY_ID.get(c.id)?.colour ?? "#ffffff")),
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.comets && eph !== null;
    lines.visible = on;
    for (const x of comae.sprites) x.visible = false;
    if (!on) {
      if (canvas.dataset.cometTails !== "0") canvas.dataset.cometTails = "0";
      if (canvas.dataset.cometComae !== "") canvas.dataset.cometComae = "";
      return;
    }
    const fov = ((camera instanceof PerspectiveCamera ? camera.fov : 50) * Math.PI) / 180;
    let comaNames = "";
    const pos = lines.geometry.getAttribute("position") as BufferAttribute;
    const col = lines.geometry.getAttribute("color") as BufferAttribute;
    const P = pos.array as Float32Array;
    const C = col.array as Float32Array;
    let v = 0;
    let drawn = 0;
    // One polyline (N points, ecliptic offsets from the nucleus in s.poly) into the segment buffer, fading out.
    const emit = (colour: Color, alpha: number) => {
      for (let k = 0; k < N - 1; k++) {
        for (const j of [k, k + 1]) {
          s.ecl[0] = s.poly[3 * j]!;
          s.ecl[1] = s.poly[3 * j + 1]!;
          s.ecl[2] = s.poly[3 * j + 2]!;
          sceneFromEcliptic(s.ecl, s.sc);
          P[3 * v] = s.base[0]! + s.sc[0]!;
          P[3 * v + 1] = s.base[1]! + s.sc[1]!;
          P[3 * v + 2] = s.base[2]! + s.sc[2]!;
          C[4 * v] = colour.r;
          C[4 * v + 1] = colour.g;
          C[4 * v + 2] = colour.b;
          C[4 * v + 3] = alpha * (1 - j / (N - 1));
          v++;
        }
      }
    };
    for (let c = 0; c < COMETS.length; c++) {
      const i = COMETS[c]!.i;
      if (!frame.ok[i] || eph.peek(COMETS[c]!.id, st.t, s.state) !== "ok") continue;
      const a = Math.min(activity(distanceAu(s.state)), ACTIVITY_CAP);
      if (a <= 0) continue;
      drawn++;
      toCamera(frame.world, rig.cam, s.base, 3 * i, 0);
      // The coma: full beyond COMA_FADE_OUT radii, none inside COMA_FADE_IN, and only when at least a pixel wide.
      const R = comaRadiusKm(distanceAu(s.state));
      const d = Math.hypot(s.base[0]!, s.base[1]!, s.base[2]!);
      const x = Math.min(1, Math.max(0, (d / R - COMA_FADE_IN) / (COMA_FADE_OUT - COMA_FADE_IN)));
      const fade = x * x * (3 - 2 * x);
      const sprite = comae.sprites[c]!;
      if (R > 0 && fade > 0 && pixelRadius(R, d, fov, size.height) >= COMA_MIN_PX) {
        sprite.position.set(s.base[0]!, s.base[1]!, s.base[2]!);
        sprite.scale.setScalar(2 * R);
        sprite.material.opacity = COMA_OPACITY * fade;
        sprite.visible = true;
        comaNames = comaNames ? `${comaNames},${COMETS[c]!.name}` : COMETS[c]!.name;
      }
      const alpha = Math.min(1, 0.25 + 0.35 * a);
      // Ion tail: straight, along the solar wind relative to the comet.
      ionTailDirection(s.state, s.state.subarray(3), s.ion);
      const len = ION_TAIL_KM_AT_1AU * a;
      for (let k = 0; k < N; k++) {
        const f = (len * k) / (N - 1);
        s.poly[3 * k] = s.ion[0]! * f;
        s.poly[3 * k + 1] = s.ion[1]! * f;
        s.poly[3 * k + 2] = s.ion[2]! * f;
      }
      emit(ION_COLOUR, alpha);
      for (const beta of DUST_BETAS) {
        dustTail(s.state, s.state.subarray(3), MU_SUN, beta, DUST_AGE_S, s.poly, N);
        emit(s.colours[c]!, alpha * 0.8);
      }
    }
    lines.geometry.setDrawRange(0, v);
    pos.needsUpdate = true;
    col.needsUpdate = true;
    // For e2e specs: how many comets have tails this frame.
    const d = String(drawn);
    if (canvas.dataset.cometTails !== d) canvas.dataset.cometTails = d;
    // ... and which have a coma drawn (T-124).
    if (canvas.dataset.cometComae !== comaNames) canvas.dataset.cometComae = comaNames;
  }, PRIORITY.objects);

  return (
    <>
      <primitive object={lines} />
      {comae.sprites.map((x) => (
        <primitive key={x.name} object={x} />
      ))}
    </>
  );
}
