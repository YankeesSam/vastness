import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { PerspectiveCamera } from "three";
import { setCameraSource } from "../../app/store/url-sync";
import { viewStore } from "../../app/store/view";
import type { FragmentCamera } from "../../core/share/fragment";
import {
  eyeOffset,
  keyAction,
  MIN_DISTANCE_KM,
  minDistanceFor,
  orbit,
  panDelta,
  pinch,
  wheelSteps,
  zoom,
  blendAngle,
  directionAngles,
} from "../../core/camera/orbit";
import { keepFramed } from "../../core/scale/mapping";
import { flightAt, frameDistance, planFlight, type Flight } from "../../core/camera/flyto";
import { exoSystem, systemDistanceKm } from "../../core/exosystem";
import { neighbourById } from "../../core/neighbours";
import type { BodyFrame } from "../bodies/Bodies";
import { LANDING_BODY, objectIndex } from "../bodies/positions";
import { useRig, type Rig } from "../rig";
import { PRIORITY } from "../Scene";
import { reducedMotion } from "../motion";
import { nearestKeyAt, attitudeEntry, type AttitudeTrack, type RideInstrument } from "../../core/attitude/track";
import { boresightView, createRideView, fovSpan, type RideView } from "../../core/camera/boresight";
import { loadAttitudeIndex, loadPointing } from "../spacecraft/tracks";

/** VN-CAM-007: while riding, the camera looks at a point this far along the boresight (km). */
export const RIDE_LOOK_KM = 1e5;

/** VN-CAM-007: what a ride needs once loaded: the pointing track, its tolerance and the instruments. */
export interface Riding {
  key: string;
  track: AttitudeTrack;
  tolerance: number;
  /** The instruments on the pointing frame, the one looked along at `main`. */
  instruments: RideInstrument[];
  main: number;
  /** The vertical field of view that frames every instrument's field, degrees. */
  fovDeg: number;
  /** Per instrument, its view at the last image. */
  views: RideView[];
  /** Whether `view` holds a pointing yet (the last image's, between images). */
  viewed: boolean;
}

/** Loads the ride's pointing; null (nothing to ride) where the craft or instrument has none. */
export async function loadRiding(craft: number, instrument: string): Promise<Riding | null> {
  const p = attitudeEntry(await loadAttitudeIndex(), craft)?.pointing;
  const main = p ? p.instruments.findIndex((i) => i.id === instrument) : -1;
  if (!p || main < 0) return null;
  const track = await loadPointing(p);
  const span = Math.max(...p.instruments.map(fovSpan));
  return {
    key: `${craft}:${instrument}`,
    track,
    tolerance: p.tolerance_s,
    instruments: p.instruments,
    main,
    fovDeg: (1.4 * span * 180) / Math.PI,
    views: p.instruments.map((i) => createRideView(i.corners.length)),
    viewed: false,
  };
}

// VN-CAM-001: orbit (drag), pan (right or shift drag, two-finger drag), exponential zoom (wheel, pinch, + and -),
// arrow keys. VN-CAM-002: a new camera target starts a fly-to; VN-CAM-003: once there the camera follows it, and
// Escape or a pan releases it. The maths is in src/core/camera; this turns DOM events into calls on the rig.

/** The closest the camera may come to the rig's focus (the followed object's drawn radius, VN-SCL-002). */
export function minDistance(rig: Rig, frame: BodyFrame): number {
  const i = objectIndex(rig.follow);
  return i >= 0 ? minDistanceFor(frame.radius[i]!) : MIN_DISTANCE_KM;
}

/** Where a flight to an object ends: a star with known planets frames its system (VN-EXT-038), the rest themselves. */
function arrivalDistance(id: number, radiusKm: number): number {
  const star = neighbourById(id);
  const system = star ? exoSystem(star) : null;
  return Math.max(frameDistance(radiusKm), system ? systemDistanceKm(system) : 0);
}

/** VN-UI-011: ambient mode's camera: the length of a flight, s, and how fast it turns about what it looks at, rad/s. */
const AMBIENT_FLIGHT_S = 9;
const AMBIENT_TURN = (1.2 * Math.PI) / 180;

/** A fly-to in progress: from a fixed start focus to a body, timed in real seconds. */
interface Flying {
  plan: Flight;
  /** VN-CAM-006: reduced motion, so the flight is an instant cut. */
  instant: boolean;
  /** VN-UI-011: a slow flight's length, s. */
  seconds: number | undefined;
  to: number;
  start: Float64Array;
  elapsed: number;
  /** The view direction at the start, rad (a flight to a landing site swings it to look straight down, VN-EXT-029). */
  az: number;
  el: number;
}

/** Releases follow and cancels a flight: the focus stays where it is and no longer moves (VN-CAM-003). */
export function release(rig: Rig, flying: { current: Flying | null }): void {
  rig.follow = null;
  flying.current = null;
}

/** VN-UI-002: jumps to a shared camera (no fly-to) and follows its target. */
export function placeCamera(rig: Rig, flying: { current: Flying | null }, cam: FragmentCamera): void {
  flying.current = null;
  rig.follow = cam.target;
  rig.orbit.distance = cam.distanceKm;
  rig.orbit.azimuth = cam.azimuth;
  rig.orbit.elevation = cam.elevation;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export function Controls({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const el = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const scratch = useMemo(
    () => ({ eye: new Float64Array(3), pan: new Float64Array(3), point: { u: 0, w: 0 }, angles: new Float64Array(2) }),
    [],
  );
  const flying = useMemo<{ current: Flying | null }>(() => ({ current: null }), []);
  /** VN-CAM-007: the ride in progress, once its pointing is loaded. */
  const riding = useMemo<{ current: Riding | null; q: Float64Array; up: Float64Array }>(
    () => ({ current: null, q: new Float64Array(4), up: new Float64Array(3) }),
    [],
  );
  /** The followed object's drawn radius last frame (VN-SCL-003). */
  const lastRadius = useMemo(() => ({ id: null as number | null, r: 0 }), []);

  useEffect(() => {
    const fov = () => ((camera instanceof PerspectiveCamera ? camera.fov : 50) * Math.PI) / 180;
    const pointers = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const centroid = () => {
      let x = 0;
      let y = 0;
      for (const p of pointers.values()) {
        x += p.x;
        y += p.y;
      }
      return { x: x / pointers.size, y: y / pointers.size };
    };
    // Any manual zoom or orbit ends a flight where it is (the focus stops; follow is not resumed half way).
    // VN-CAM-007: looking around by hand ends a ride; the camera then orbits the spacecraft
    const unride = () => {
      if (viewStore.getState().ride) viewStore.getState().setRide(null);
    };
    const interrupt = () => {
      unride();
      if (flying.current) release(rig, flying);
    };
    const pan = (dx: number, dy: number) => {
      unride();
      release(rig, flying);
      panDelta(rig.orbit, dx, dy, el.clientHeight || 1, fov(), scratch.pan);
      rig.focus[0] = rig.focus[0]! + scratch.pan[0]!;
      rig.focus[1] = rig.focus[1]! + scratch.pan[1]!;
      rig.focus[2] = rig.focus[2]! + scratch.pan[2]!;
    };

    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size >= 2) {
        const s0 = spread();
        const c0 = centroid();
        p.x = e.clientX;
        p.y = e.clientY;
        const c1 = centroid();
        interrupt();
        if (s0 > 0) pinch(rig.orbit, spread() / s0, minDistance(rig, frame));
        if (c1.x !== c0.x || c1.y !== c0.y) pan(c1.x - c0.x, c1.y - c0.y);
        return;
      }
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (e.shiftKey || (e.buttons & 2) !== 0 || (e.buttons & 4) !== 0) pan(dx, dy);
      else if (dx !== 0 || dy !== 0) {
        interrupt();
        const perPx = Math.PI / (el.clientHeight || 1);
        orbit(rig.orbit, -dx * perPx, dy * perPx);
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      interrupt();
      zoom(rig.orbit, wheelSteps(e.deltaY, e.deltaMode), minDistance(rig, frame));
    };
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key === "Escape") {
        if (e.defaultPrevented) return;
        if (viewStore.getState().ride) unride();
        else release(rig, flying);
        return;
      }
      const a = keyAction(e.key);
      if (!a) return;
      e.preventDefault();
      interrupt();
      if (a.kind === "orbit") orbit(rig.orbit, a.dAz, a.dEl);
      else zoom(rig.orbit, a.steps, minDistance(rig, frame));
    };
    const menu = (e: Event) => e.preventDefault();
    // VN-UI-002: a shared camera is placed at once; the URL fragment reads the camera back.
    const request = viewStore.getState().cameraRequest;
    if (request) placeCamera(rig, flying, request);
    setCameraSource(() => ({
      target: rig.follow ?? flying.current?.to ?? viewStore.getState().target,
      distanceKm: rig.orbit.distance,
      azimuth: rig.orbit.azimuth,
      elevation: rig.orbit.elevation,
    }));
    // A camera target request starts a fly-to from the current focus (VN-CAM-002).
    const ride = (r: { craft: number; instrument: string } | null) => {
      riding.current = null;
      if (!r) return;
      const key = `${r.craft}:${r.instrument}`;
      flying.current = null;
      rig.follow = r.craft; // leaving the ride, the camera orbits the spacecraft
      void loadRiding(r.craft, r.instrument)
        .then((x) => {
          const now = viewStore.getState().ride;
          if (x && now && `${now.craft}:${now.instrument}` === key) riding.current = x;
          else if (!x && now) viewStore.getState().setRide(null);
        })
        .catch(() => viewStore.getState().setRide(null));
    };
    ride(viewStore.getState().ride);
    const unsubscribe = viewStore.subscribe((s, prev) => {
      if (s.cameraSeq !== prev.cameraSeq && s.cameraRequest) placeCamera(rig, flying, s.cameraRequest);
      if (s.ride !== prev.ride) ride(s.ride);
      if (s.targetSeq === prev.targetSeq) return;
      unride();
      const i = objectIndex(s.target);
      if (i < 0) return;
      rig.follow = null;
      const instant = reducedMotion();
      const seconds = s.ambient ? AMBIENT_FLIGHT_S : undefined;
      const end = s.targetDistanceKm ?? arrivalDistance(s.target, frame.radius[i]!);
      flying.current = {
        plan: planFlight(0, rig.orbit.distance, end, instant, seconds),
        instant,
        seconds,
        to: s.target,
        start: Float64Array.from(rig.focus),
        elapsed: 0,
        az: rig.orbit.azimuth,
        el: rig.orbit.elevation,
      };
    });

    el.style.touchAction = "none";
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    window.addEventListener("keydown", key);
    return () => {
      setCameraSource(null);
      unsubscribe();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", menu);
      window.removeEventListener("keydown", key);
    };
  }, [el, camera, rig, scratch, flying, riding]);

  // Each frame: a flight moves focus and distance along its curve; otherwise the focus follows its body and the
  // distance respects its radius. Then the eye sits on the orbit.
  useFrame((_, dt) => {
    const f = flying.current;
    const j = f ? objectIndex(f.to) : -1;
    if (f && j >= 0 && frame.ok[j]) {
      const ex = frame.world[3 * j]!;
      const ey = frame.world[3 * j + 1]!;
      const ez = frame.world[3 * j + 2]!;
      if (f.elapsed === 0) {
        // Planned on the first frame with the end position; the end keeps moving with its body after that.
        const D = Math.hypot(ex - f.start[0]!, ey - f.start[1]!, ez - f.start[2]!);
        f.plan = planFlight(D, f.plan.w0, f.plan.w1, f.instant, f.seconds);
      }
      f.elapsed += dt; // wall-clock: a slow or hidden frame shortens the rest of the flight, never lengthens it
      const tau = f.plan.duration > 0 ? f.elapsed / f.plan.duration : 1;
      const p = flightAt(f.plan, tau, scratch.point);
      rig.focus[0] = f.start[0]! + (ex - f.start[0]!) * p.u;
      rig.focus[1] = f.start[1]! + (ey - f.start[1]!) * p.u;
      rig.focus[2] = f.start[2]! + (ez - f.start[2]!) * p.u;
      rig.orbit.distance = p.w;
      const b = LANDING_BODY[j]!;
      if (b >= 0 && frame.ok[b]) {
        // VN-EXT-029: arrive looking straight down on a landing site, never from under the ground
        const n = directionAngles(
          ex - frame.world[3 * b]!,
          ey - frame.world[3 * b + 1]!,
          ez - frame.world[3 * b + 2]!,
          scratch.angles,
        );
        rig.orbit.azimuth = blendAngle(f.az, n[0]!, p.u);
        rig.orbit.elevation = f.el + (n[1]! - f.el) * p.u;
      }
      if (tau >= 1) {
        rig.follow = f.to;
        flying.current = null;
      }
    }
    const i = objectIndex(rig.follow);
    // VN-SCL-003: through a scale switch the followed body keeps its apparent size (close in), so it stays framed.
    if (i >= 0) {
      if (lastRadius.id === rig.follow)
        rig.orbit.distance = keepFramed(rig.orbit.distance, lastRadius.r, frame.radius[i]!);
      lastRadius.r = frame.radius[i]!;
    }
    lastRadius.id = rig.follow;
    if (i >= 0 && frame.ok[i]) {
      rig.focus[0] = frame.world[3 * i]!;
      rig.focus[1] = frame.world[3 * i + 1]!;
      rig.focus[2] = frame.world[3 * i + 2]!;
    }
    if (viewStore.getState().ambient && !reducedMotion()) orbit(rig.orbit, AMBIENT_TURN * dt, 0);
    const min = minDistance(rig, frame);
    if (rig.orbit.distance < min) rig.orbit.distance = min;
    eyeOffset(rig.orbit, scratch.eye);
    rig.cam[0] = rig.focus[0]! + scratch.eye[0]!;
    rig.cam[1] = rig.focus[1]! + scratch.eye[1]!;
    rig.cam[2] = rig.focus[2]! + scratch.eye[2]!;
    // VN-CAM-007: riding, the camera sits on the spacecraft and looks along the instrument's boresight; between
    // images (beyond the tolerance) it holds the last image's pointing
    const r = viewStore.getState().ride ? riding.current : null;
    const c = r ? objectIndex(viewStore.getState().ride!.craft) : -1;
    let image = "";
    if (r && c >= 0 && frame.ok[c]) {
      const k = nearestKeyAt(r.track, viewStore.getState().t, r.tolerance, riding.q);
      if (k >= 0) {
        r.instruments.forEach((ins, n) => boresightView(riding.q, ins, r.views[n]!));
        r.viewed = true;
      }
      image = k >= 0 ? "yes" : "no";
    }
    if (r && image && r.viewed) {
      for (let a = 0; a < 3; a++) {
        rig.cam[a] = frame.world[3 * c + a]!;
        rig.focus[a] = rig.cam[a]! + r.views[r.main]!.forward[a]! * RIDE_LOOK_KM;
      }
      riding.up.set(r.views[r.main]!.up);
      if (rig.ride?.views !== r.views) rig.ride = { up: riding.up, fovDeg: r.fovDeg, views: r.views, main: r.main };
    } else rig.ride = null;
    // For e2e specs: the ride (craft:instrument) and whether an image is within the tolerance now
    const rk = rig.ride && r ? r.key : "";
    if (el.dataset.ride !== rk) el.dataset.ride = rk;
    const ri = rig.ride ? image : "";
    if (el.dataset.rideImage !== ri) el.dataset.rideImage = ri;
    // For e2e specs: the camera distance (4 significant digits) and the followed ID.
    const d = rig.orbit.distance.toPrecision(4);
    if (el.dataset.cameraDistance !== d) el.dataset.cameraDistance = d;
    const fo = String(rig.follow ?? "");
    if (el.dataset.follow !== fo) {
      el.dataset.follow = fo;
      viewStore.getState().setFollowing(rig.follow); // VN-ACC-002: announced by the app
    }
    const fl = flying.current ? String(flying.current.to) : "";
    if (el.dataset.flying !== fl) el.dataset.flying = fl;
  }, PRIORITY.rig);

  return null;
}
