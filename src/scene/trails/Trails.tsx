import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, Color, Line, Matrix3, ShaderMaterial, Vector3 } from "three";
import { CATALOG_BY_ID } from "../../app/catalog";
import { useView, viewStore } from "../../app/store/view";
import { QUALITY } from "../../core/quality";
import { mapTrail } from "../../core/scale/mapping";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { sceneFromEcliptic } from "../../core/frames";
import { frameAxes, GALAXY, galaxyShift, pathPoint, SUN, type PathFrame, type StateOf } from "../../core/pathframe";
import { splitDouble, type Evaluate } from "../../core/orbits/sample";
import { PLANET_COVERAGE } from "../../core/time/clock";
import {
  createTrailSamples,
  sampleTrail,
  trailRange,
  trailStale,
  type TrailRange,
  type TrailSamples,
} from "../../core/trails/sample";
import type { BodyFrame } from "../bodies/Bodies";
import { DRAWN_BODIES, SCALE_TABLE, SCENE_OBJECTS } from "../bodies/positions";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// VN-CAT-004: spacecraft trails, sampled by curvature from the ephemeris (src/core/trails). The part before the
// simulation time is solid and the predicted part after it dashed (dashes in time, so they do not crawl as the camera
// moves), over the range in the view store. Relative-to-eye vertices as for the orbits (VN-SCN-004, ADR-0004).
// Like the orbits, trails read only chunks in memory until the first complete frame, then load what they need.
// VN-SCN-014, VN-SCN-015: with the paths seen from a body, each vertex holds the frame coordinates of its point
// (relative to the centre at its own time, in turning axes when co-rotating); the basis uniform turns them into the
// scene's axes as they are at the time shown and the offset places them about the centre's drawn place. The planets
// and the Moon have trails only then (their orbits are hidden). Not pushed out of enlarged bodies in that view.
// VN-SCN-033 (T-290): in the Galaxy's frame the Sun moves too, so the vertices are places along its way (galaxyShift)
// and are drawn about where the Sun was at J2000; the Sun gets a trail, the straight line the planets wind about.

const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 low;
attribute float u;
uniform mat3 basis;
uniform vec3 offHigh;
uniform vec3 offLow;
varying float vU;
void main() {
  vec3 rel = (basis * position + offHigh) + (basis * low + offLow);
  vU = u;
  gl_Position = projectionMatrix * viewMatrix * vec4(rel, 1.0);
  #include <logdepthbuf_vertex>
}
`;

// u: time from now over the range on that side, -1 (oldest) .. 0 (now) .. 1 (farthest prediction).
const fragment = /* glsl */ `
#include <logdepthbuf_pars_fragment>
uniform vec3 color;
varying float vU;
void main() {
  #include <logdepthbuf_fragment>
  if (vU > 0.0 && fract(vU * 48.0) > 0.55) discard;
  float a = vU > 0.0 ? 0.75 - 0.35 * vU : 0.85 - 0.6 * (-vU);
  gl_FragColor = vec4(color, a);
  #include <colorspace_fragment>
}
`;

const IDENTITY = new Matrix3();
/** VN-SCN-015: frame coordinates to scene axes at the time shown (shared by all trails, set each frame). */
const basisMatrix = new Matrix3();

/** Frames between retries of a trail whose last sample had positions missing. */
const RETRY_FRAMES = 10;

interface Trail {
  index: number;
  /** VN-EXT-015, VN-SCN-008: comets and dwarf planets show only with their layer. */
  layer: "comets" | "dwarfs" | "asteroids" | null;
  /** VN-SCN-014: a planet or the Moon, trailed only while the paths are seen from a body. */
  body: boolean;
  /** The frame the samples were taken in ("" heliocentric, else centre and "r" when turning). */
  frameKey: string;
  id: number;
  coverage: { start: number; end: number } | null;
  range: TrailRange;
  samples: TrailSamples;
  evaluate: Evaluate;
  line: Line<BufferGeometry, ShaderMaterial>;
  high: Float32Array;
  low: Float32Array;
  u: Float32Array;
  /** The drawn geometry came from a sample with no positions missing. */
  complete: boolean;
  /** Points in the drawn geometry. */
  drawn: number;
  /** Frames since the last resample that had positions missing. */
  waited: number;
  /** Index of the drawn point at the simulation time it was sampled for. */
  split: number;
  /** The drawn samples (true positions, scene frame km; times, TDB s). */
  pos: Float64Array;
  t: Float64Array;
  /** Their positions after the scale mapping. */
  mapped: Float64Array;
  /** D-002: true positions of the bodies at each drawn sample (3 per body per sample) and which were evaluated. */
  bodyTruth: Float64Array;
  bodyOk: Uint8Array;
  /** bodyTruth holds every body the drawn samples need. */
  bodies: boolean;
  /** The scale amount the geometry was mapped at. */
  amount: number;
}

export function Trails({ eph, frame }: { eph: Ephemeris | null; frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const gate = useMemo(() => ({ open: false }), []);
  // VN-SCN-014: the frame the trails are being sampled in, and states read as the gate allows
  const look = useMemo(() => {
    const l: { frame: PathFrame; stateOf: StateOf } = {
      frame: { centre: null, rotating: false },
      stateOf: (id, t, out, o) => !!eph && (gate.open ? eph.state(id, t, out, o) : eph.peek(id, t, out, o)) === "ok",
    };
    return l;
  }, [eph, gate]);
  // VN-PRF-003: the tier sets each trail's point budget
  const points = useView((s) => QUALITY[s.quality].trailPoints);

  const trails = useMemo<Trail[]>(() => {
    if (!eph) return [];
    const out: Trail[] = [];
    SCENE_OBJECTS.forEach((o, index) => {
      // VN-EXT-015: comets have trails too, shown with the comets layer
      if (
        (o.kind !== "spacecraft" &&
          o.kind !== "comet" &&
          o.kind !== "dwarf" &&
          o.kind !== "asteroid" &&
          o.kind !== "body") ||
        (!eph.has(o.id) && o.id !== SUN)
      )
        return;
      const samples = createTrailSamples(points);
      const high = new Float32Array(3 * samples.capacity);
      const low = new Float32Array(3 * samples.capacity);
      const u = new Float32Array(samples.capacity);
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(high, 3));
      geometry.setAttribute("low", new BufferAttribute(low, 3));
      geometry.setAttribute("u", new BufferAttribute(u, 1));
      geometry.setDrawRange(0, 0);
      const material = new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          basis: { value: new Matrix3() },
          offHigh: { value: new Vector3() },
          offLow: { value: new Vector3() },
          color: { value: new Color(CATALOG_BY_ID.get(o.id)?.colour ?? "#ffffff") },
        },
        transparent: true,
        depthWrite: false,
      });
      const line = new Line(geometry, material);
      line.frustumCulled = false;
      line.visible = false;
      line.name = `trail-${o.name}`;
      const st = new Float64Array(6);
      const sc = new Float64Array(3);
      const evaluate: Evaluate = (t, p, k) => {
        if (look.frame.centre !== null) return pathPoint(look.stateOf, o.id, t, look.frame, p, k);
        if ((gate.open ? eph.state(o.id, t, st) : eph.peek(o.id, t, st)) !== "ok") return false;
        sceneFromEcliptic(st, sc);
        p[k] = sc[0]!;
        p[k + 1] = sc[1]!;
        p[k + 2] = sc[2]!;
        return true;
      };
      out.push({
        index,
        id: o.id,
        body: o.kind === "body",
        frameKey: "",
        layer:
          o.kind === "comet" ? "comets" : o.kind === "dwarf" ? "dwarfs" : o.kind === "asteroid" ? "asteroids" : null,
        coverage: o.id === SUN ? PLANET_COVERAGE : eph.coverage(o.id),
        range: { t0: 0, now: 0, t1: 0 },
        samples,
        evaluate,
        line,
        high,
        low,
        u,
        complete: false,
        drawn: 0,
        waited: 0,
        split: 0,
        pos: new Float64Array(3 * samples.capacity),
        t: new Float64Array(samples.capacity),
        mapped: new Float64Array(3 * samples.capacity),
        bodyTruth: new Float64Array(3 * SCALE_TABLE.n * samples.capacity),
        bodyOk: new Uint8Array(SCALE_TABLE.n * samples.capacity),
        bodies: false,
        amount: -1,
      });
    });
    return out;
  }, [eph, gate, look, points]);

  useEffect(
    () => () => {
      for (const tr of trails) {
        tr.line.geometry.dispose();
        tr.line.material.dispose();
      }
    },
    [trails],
  );

  const split = useMemo(() => new Float32Array(2), []);

  /**
   * D-002: true positions of the bodies at each drawn sample of a trail, only for bodies near enough (by distance
   * from the Sun, SCALE_TABLE.reachMin/Max) to push it; a moon brings its parent. False while a chunk is loading.
   */
  const fillBodies = useMemo(() => {
    const st6 = new Float64Array(6);
    const sc = new Float64Array(3);
    const n = SCALE_TABLE.n;
    const body = (tr: Trail, i: number, j: number): boolean => {
      if (tr.bodyOk[n * i + j]) return true;
      const id = DRAWN_BODIES[j]!.horizonsId;
      const status = gate.open ? eph!.state(id, tr.t[i]!, st6) : eph!.peek(id, tr.t[i]!, st6);
      if (status !== "ok") return status !== "loading";
      sceneFromEcliptic(st6, sc);
      const o = 3 * (n * i + j);
      tr.bodyTruth[o] = sc[0]!;
      tr.bodyTruth[o + 1] = sc[1]!;
      tr.bodyTruth[o + 2] = sc[2]!;
      tr.bodyOk[n * i + j] = 1;
      return true;
    };
    return (tr: Trail): boolean => {
      let done = true;
      tr.bodyOk.fill(0, 0, n * tr.drawn);
      for (let i = 0; i < tr.drawn; i++) {
        const r = Math.hypot(tr.pos[3 * i]!, tr.pos[3 * i + 1]!, tr.pos[3 * i + 2]!);
        for (let j = 0; j < n; j++) {
          if (!(r >= SCALE_TABLE.reachMin[j]! && r <= SCALE_TABLE.reachMax[j]!)) continue;
          const p = SCALE_TABLE.parent[j]!;
          if (p >= 0 && !body(tr, i, p)) done = false;
          if (!body(tr, i, j)) done = false;
          // A moon whose parent is missing would not be stretched: leave both out.
          if (p >= 0 && !tr.bodyOk[n * i + p]) tr.bodyOk[n * i + j] = 0;
        }
      }
      return done;
    };
  }, [eph, gate]);
  const off = useMemo(() => new Float64Array(3), []);
  const axes = useMemo(() => new Float64Array(9), []);
  const col = useMemo(() => new Float64Array(3), []);
  const shift = useMemo(() => new Float64Array(3), []);
  const centreIndex = useMemo(() => new Map(SCENE_OBJECTS.map((o, i) => [o.id, i])), []);

  useFrame(() => {
    const st = viewStore.getState();
    if (!gate.open) {
      let all = 1;
      for (let i = 0; i < frame.ok.length; i++) all &= frame.ok[i]! | frame.outside[i]!;
      gate.open = all === 1;
    }
    let shown = 0;
    let pending = 0;
    let gap = 0;
    // VN-SCN-014, VN-SCN-015: the frame now, its axes at the time shown (as scene columns) and the centre's drawn place
    const pf = st.pathFrame;
    look.frame = pf;
    const key = pf.centre === null ? "" : `${pf.centre}${pf.rotating ? "r" : ""}`;
    const galaxy = pf.centre === GALAXY;
    const ci = pf.centre === null ? -1 : (centreIndex.get(galaxy ? SUN : pf.centre) ?? -1);
    const framed = key !== "" && ci >= 0 && frame.ok[ci] === 1 && frameAxes(look.stateOf, pf, st.t, axes);
    if (framed) {
      const e = basisMatrix.elements;
      for (let k = 0; k < 3; k++) {
        sceneFromEcliptic(axes.subarray(3 * k, 3 * k + 3), col);
        // column k: the scene direction of frame axis k
        e[3 * k] = col[0]!;
        e[3 * k + 1] = col[1]!;
        e[3 * k + 2] = col[2]!;
      }
    }
    // the frame's origin from the drawn centre: none, or how far back along its way the Sun was at J2000
    shift.fill(0);
    if (galaxy) sceneFromEcliptic(galaxyShift(st.t, col), shift);
    const dk = framed ? key : "none";
    if (canvas.dataset.pathFrame !== dk) canvas.dataset.pathFrame = dk;
    for (const tr of trails) {
      const cov = tr.coverage;
      if (tr.frameKey !== key) {
        // a new frame: what was drawn is in other coordinates
        tr.frameKey = key;
        tr.samples.count = 0;
        tr.complete = false;
        tr.drawn = 0;
        tr.line.geometry.setDrawRange(0, 0);
      }
      if (
        !st.layers.trails ||
        (key !== "" && !framed) ||
        (tr.body && (key === "" || tr.id === pf.centre || (tr.id === SUN && !galaxy))) ||
        (tr.layer !== null && !st.layers[tr.layer]) ||
        !cov ||
        !trailRange(st.t, st.trailDays, st.trailDays, cov, tr.range)
      ) {
        tr.line.visible = false;
        continue;
      }
      const s = tr.samples;
      // D-004: a resample with positions missing (chunks loading) would join its neighbours by chords across the
      // gap, so it replaces the drawn trail only when nothing complete is drawn yet; it is retried each frame.
      let upload = false;
      // While chunks are loading (positions missing) a trail is retried every RETRY_FRAMES frames, not every frame:
      // a full resample is thousands of evaluations and would hold up the downloads it waits for.
      if (trailStale(s, tr.range) && (s.missing === 0 || ++tr.waited >= RETRY_FRAMES)) {
        tr.waited = 0;
        sampleTrail(tr.evaluate, tr.range, s);
        upload = !(s.missing > 0 && tr.complete);
      }
      if (upload) {
        tr.complete = s.missing === 0;
        tr.drawn = s.count;
        tr.split = s.split;
        tr.pos.set(s.pos.subarray(0, 3 * s.count));
        tr.t.set(s.t.subarray(0, s.count));
        tr.bodies = false;
        const r = tr.range;
        const back = r.now - r.t0 || 1;
        const ahead = r.t1 - r.now || 1;
        for (let i = 0; i < s.count; i++) {
          const dt = s.t[i]! - r.now;
          tr.u[i] = dt < 0 ? dt / back : dt / ahead;
        }
        tr.line.geometry.setDrawRange(0, s.count);
        tr.line.geometry.getAttribute("u").needsUpdate = true;
      }
      // D-002: in exaggerated scale (or on the way there) each vertex is pushed out of enlarged bodies as the marker
      // is, against the bodies at the vertex's own time; their positions are kept per vertex, so a switch only remaps.
      const amount = key === "" ? frame.scale.amount : 0;
      if (upload || amount !== tr.amount || (amount > 0 && !tr.bodies)) {
        if (amount > 0 && !tr.bodies) tr.bodies = fillBodies(tr);
        tr.amount = amount;
        if (key === "") mapTrail(SCALE_TABLE, amount, tr.bodyTruth, tr.bodyOk, tr.pos, tr.drawn, tr.mapped);
        else tr.mapped.set(tr.pos.subarray(0, 3 * tr.drawn));
        // World positions as high and low float32 parts; the camera offset goes in the uniforms.
        for (let i = 0; i < 3 * tr.drawn; i++) {
          splitDouble(tr.mapped[i]!, split, 0);
          tr.high[i] = split[0]!;
          tr.low[i] = split[1]!;
        }
        const g = tr.line.geometry;
        g.getAttribute("position").needsUpdate = true;
        g.getAttribute("low").needsUpdate = true;
      }
      // Still waiting on chunks: nothing complete drawn yet, or the range moved and the resample is not in.
      if (!tr.complete || trailStale(s, tr.range)) pending++;
      tr.line.visible = tr.drawn > 1;
      if (!tr.line.visible) continue;
      shown++;
      // For e2e specs (D-002): how far the trail's point at its sampling time lies from the marker drawn now.
      if (key === "" && frame.ok[tr.index] && tr.t[tr.split] === st.t) {
        const m = 3 * tr.split;
        const w = 3 * tr.index;
        gap = Math.max(
          gap,
          Math.hypot(
            tr.mapped[m]! - frame.world[w]!,
            tr.mapped[m + 1]! - frame.world[w + 1]!,
            tr.mapped[m + 2]! - frame.world[w + 2]!,
          ),
        );
      }
      const u = tr.line.material.uniforms;
      const hi = u.offHigh!.value as Vector3;
      const lo = u.offLow!.value as Vector3;
      (u.basis!.value as Matrix3).copy(key === "" ? IDENTITY : basisMatrix);
      for (let k = 0; k < 3; k++) {
        off[k] = (key === "" ? 0 : frame.world[3 * ci + k]! - shift[k]!) - rig.cam[k]!; // float64 on the CPU
        splitDouble(off[k]!, split, 0);
        hi.setComponent(k, split[0]!);
        lo.setComponent(k, split[1]!);
      }
    }
    // For e2e specs: how many trails are drawn, and how many in range still wait on their samples.
    const c = String(shown);
    if (canvas.dataset.trails !== c) canvas.dataset.trails = c;
    const p = String(pending);
    if (canvas.dataset.trailsPending !== p) canvas.dataset.trailsPending = p;
    const g = gap.toExponential(0);
    if (canvas.dataset.trailGap !== g) canvas.dataset.trailGap = g;
  }, PRIORITY.objects);

  return (
    <>
      {trails.map((tr) => (
        <primitive key={tr.index} object={tr.line} />
      ))}
    </>
  );
}
