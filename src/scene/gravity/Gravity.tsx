import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { Group, Mesh, MeshBasicMaterial, PerspectiveCamera, RingGeometry } from "three";
import { viewStore } from "../../app/store/view";
import { BODIES } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import { combineStates, gravityReach, HILL_BODIES, LAGRANGE_PAIRS, lagrangePoints } from "../../core/gravity";
import { pixelRadius } from "../../core/labels/declutter";
import type { BodyFrame } from "../bodies/Bodies";
import { objectIndex } from "../bodies/positions";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-217 (VN-SCN-011): the Lagrange points of Sun-Earth, Earth-Moon and Sun-Jupiter (L4 and L5) as small diamonds
// with labels, and each planet's and the Moon's Hill sphere (VN-INF-013) as a thin ring about it facing the camera.
// The points come from the pair's ephemeris states at the time shown (src/core/gravity.ts); each is placed at its
// true offset from an anchor body's drawn position (Earth for Sun-Earth and Earth-Moon, Jupiter for Sun-Jupiter),
// the Earth-Moon offsets stretched as the Moon is in exaggerated scale. A point closer on screen to its anchor than
// POINT_MIN_PX is left out (it would sit on the planet's marker and label). The canvas carries data-lagrange with the number of
// points drawn and data-hill with the names of the rings drawn.

const POINT_MIN_PX = 24;
/** A ring smaller than this (radius, px) or one that would fill the view is not drawn. */
const RING_MIN_PX = 6;
const RING_MAX_PX = 4000;
const MARKER_PX = 6;
const POINT_COLOUR = 0xffc861;
const POINT_CSS = "#ffc861";
const RING_COLOUR = 0x9fd6a8;
const LABEL_PRIORITY = 2;

/** Per pair, fixed: the bodies asked for (primary first), the secondary's offsets and GMs, and scene indices. */
const PAIRS = LAGRANGE_PAIRS.map((pair) => ({
  pair,
  ids: [pair.primary, ...pair.secondary],
  offsets: pair.secondary.map((_, i) => 6 * (i + 1)),
  gms: pair.secondary.map((id) => BODIES[id].gmKm3S2),
  pi: objectIndex(pair.primary),
  si: objectIndex(pair.secondary[0]!),
  // the anchor: the secondary for pairs about the Sun, else the primary (state slot, scene index)
  anchor: pair.primary === 10 ? 1 : 0,
}));

const HILL = HILL_BODIES.map((b) => ({
  b,
  bi: objectIndex(b.id),
  qi: objectIndex(b.primary),
  name: BODIES[b.id].name,
}));

export function GravityLayer({ eph, frame, board }: { eph: Ephemeris | null; frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const height = useThree((s) => s.size.height);

  const nPoints = LAGRANGE_PAIRS.reduce((n, p) => n + p.points.length, 0);
  const { group, points, rings } = useMemo(() => {
    const group = new Group();
    group.name = "gravity";
    const pointGeometry = new RingGeometry(0.5, 1, 4);
    const pointMaterial = new MeshBasicMaterial({
      color: POINT_COLOUR,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    const points = Array.from({ length: nPoints }, () => {
      const m = new Mesh(pointGeometry, pointMaterial);
      m.frustumCulled = false;
      m.renderOrder = 12;
      m.visible = false;
      group.add(m);
      return m;
    });
    const ringGeometry = new RingGeometry(0.992, 1, 128);
    const ringMaterial = new MeshBasicMaterial({
      color: RING_COLOUR,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const rings = HILL.map(() => {
      const m = new Mesh(ringGeometry, ringMaterial);
      m.frustumCulled = false;
      m.renderOrder = 11;
      m.visible = false;
      group.add(m);
      return m;
    });
    return { group, points, rings };
  }, [nPoints]);
  useEffect(
    () => () => {
      points[0]?.geometry.dispose();
      points[0]?.material.dispose();
      rings[0]?.geometry.dispose();
      rings[0]?.material.dispose();
    },
    [points, rings],
  );

  const s = useMemo(
    () => ({
      states: new Float64Array(6 * 4),
      prim: new Float64Array(6),
      sec: new Float64Array(6),
      l: new Float64Array(15),
      ecl: new Float64Array(3),
      sc: new Float64Array(3),
      drawn: new Float64Array(3),
      rel: new Float64Array(3),
      anchorEcl: new Float64Array(6),
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const on = st.layers.gravity && eph !== null;
    group.visible = on;
    let drawnPoints = 0;
    let hill = "";
    if (on) {
      const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
      let k = 0;
      for (const { pair, ids, offsets, gms, pi, si, anchor } of PAIRS) {
        let ok = true;
        for (let i = 0; i < ids.length && ok; i++) ok = eph.peek(ids[i]!, st.t, s.states, 6 * i) === "ok";
        ok = ok && frame.ok[pi] === 1 && frame.ok[si] === 1;
        const ai = anchor === 0 ? pi : si;
        let dAnchor = 0;
        let stretch = 1;
        if (ok) {
          s.prim.set(s.states.subarray(0, 6));
          combineStates(s.states, offsets, gms, s.sec);
          lagrangePoints(s.prim, s.sec, pair.mu, s.l);
          // separation on screen, from the drawn positions
          let dTrue = 0;
          let dDrawn = 0;
          for (let c = 0; c < 3; c++) {
            dTrue += (frame.truth[3 * si + c]! - frame.truth[3 * pi + c]!) ** 2;
            dDrawn += (frame.world[3 * si + c]! - frame.world[3 * pi + c]!) ** 2;
          }
          dTrue = Math.sqrt(dTrue);
          dDrawn = Math.sqrt(dDrawn);
          if (pair.primary !== 10 && dTrue > 0) stretch = dDrawn / dTrue;
          toCamera(frame.world, rig.cam, s.rel, 3 * ai);
          dAnchor = Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        }
        for (const n of pair.points) {
          const m = points[k++]!;
          m.visible = false;
          if (!ok) continue;
          const o = 3 * (n - 1);
          for (let c = 0; c < 3; c++) s.ecl[c] = s.l[o + c]! - s.states[6 * anchor + c]!;
          const off = stretch * Math.hypot(s.ecl[0]!, s.ecl[1]!, s.ecl[2]!);
          if (pixelRadius(off, dAnchor + off, fov, height) < POINT_MIN_PX) continue;
          m.visible = true;
          sceneFromEcliptic(s.ecl, s.sc);
          for (let c = 0; c < 3; c++) s.drawn[c] = frame.world[3 * ai + c]! + stretch * s.sc[c]!;
          toCamera(s.drawn, rig.cam, s.rel);
          const d = Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
          m.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
          m.quaternion.copy(camera.quaternion);
          m.scale.setScalar((MARKER_PX * 2 * d * Math.tan(fov / 2)) / Math.max(1, height));
          drawnPoints++;
          if (st.layers.labels)
            pushDeep(board, `${pair.name} L${n}`, POINT_CSS, s.rel[0]!, s.rel[1]!, s.rel[2]!, LABEL_PRIORITY);
        }
      }

      for (let i = 0; i < HILL.length; i++) {
        const { b, bi, qi, name } = HILL[i]!;
        const ring = rings[i]!;
        ring.visible = false;
        if (frame.ok[bi] !== 1 || frame.ok[qi] !== 1) continue;
        const r = Math.hypot(
          frame.truth[3 * bi]! - frame.truth[3 * qi]!,
          frame.truth[3 * bi + 1]! - frame.truth[3 * qi + 1]!,
          frame.truth[3 * bi + 2]! - frame.truth[3 * qi + 2]!,
        );
        let R = gravityReach(b, r).hillKm;
        if (b.primary !== 10 && r > 0) {
          const rd = Math.hypot(
            frame.world[3 * bi]! - frame.world[3 * qi]!,
            frame.world[3 * bi + 1]! - frame.world[3 * qi + 1]!,
            frame.world[3 * bi + 2]! - frame.world[3 * qi + 2]!,
          );
          R *= rd / r;
        }
        toCamera(frame.world, rig.cam, s.rel, 3 * bi);
        const d = Math.hypot(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        const px = pixelRadius(R, d, fov, height);
        if (!(px >= RING_MIN_PX && px <= RING_MAX_PX)) continue;
        ring.visible = true;
        ring.position.set(s.rel[0]!, s.rel[1]!, s.rel[2]!);
        ring.quaternion.copy(camera.quaternion);
        ring.scale.setScalar(R);
        hill = hill ? `${hill},${name}` : name;
      }
    }
    // For e2e specs.
    if (on) {
      const n = `${drawnPoints}`;
      if (canvas.dataset.lagrange !== n) canvas.dataset.lagrange = n;
      if (canvas.dataset.hill !== hill) canvas.dataset.hill = hill;
    } else if (canvas.dataset.lagrange !== undefined) {
      delete canvas.dataset.lagrange;
      delete canvas.dataset.hill;
    }
  }, PRIORITY.objects);

  return <primitive object={group} />;
}
