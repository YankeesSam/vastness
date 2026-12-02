import type { StoreApi } from "zustand/vanilla";
import type { FragmentCamera } from "../../core/share/fragment";
import type { ScaleMode } from "../../core/scale/mapping";
import type { Pulse, PulseOrigin } from "../../scene/pulse/pulse";
import type { Layer, ViewState } from "../store/view";
import { currentCamera } from "../store/url-sync";

// VN-SCL-006: the "How vast is it?" engine. A step is a short text plus what it does to the view: place the camera
// (at once) or fly to a target, set time and rate, switch layers and scale, select an object, send a light pulse.
// Fields left out are left as they are. The view before the tour is snapshotted so Skip can put it back.

export interface TourStep {
  id: string;
  title: string;
  body: string;
  /** Placed at once (as a preset or shared link is). */
  camera?: FragmentCamera;
  /** Flown to and followed (VN-CAM-002); applied after camera. */
  target?: number;
  /** TDB seconds since J2000; rate in simulation seconds per real second. */
  time?: { t?: number; rate?: number; paused?: boolean };
  layers?: Partial<Record<Layer, boolean>>;
  scale?: ScaleMode;
  /** A light pulse from this origin at the step's time (VN-SCL-007); null turns it off. */
  pulse?: PulseOrigin | null;
  select?: number | null;
}

export interface ViewSnapshot {
  t: number;
  rate: number;
  paused: boolean;
  layers: Record<Layer, boolean>;
  scale: ScaleMode;
  pulse: Pulse | null;
  selection: number | null;
  target: number;
  camera: FragmentCamera | null;
}

export function snapshotView(store: StoreApi<ViewState>): ViewSnapshot {
  const s = store.getState();
  return {
    t: s.t,
    rate: s.rate,
    paused: s.paused,
    layers: { ...s.layers },
    scale: s.scale,
    pulse: s.pulse,
    selection: s.selection,
    target: s.target,
    camera: currentCamera(),
  };
}

export function applyStep(store: StoreApi<ViewState>, step: TourStep): void {
  const s = store.getState();
  if (step.camera) s.setCamera(step.camera);
  if (step.target !== undefined) s.setTarget(step.target);
  if (step.time?.t !== undefined) s.setTime(step.time.t);
  if (step.time?.rate !== undefined) s.setRate(step.time.rate);
  if (step.time?.paused !== undefined) s.setPaused(step.time.paused);
  if (step.layers) for (const [k, on] of Object.entries(step.layers)) s.setLayer(k as Layer, on);
  if (step.scale) s.setScale(step.scale);
  if (step.select !== undefined) s.select(step.select);
  // after the time, so the pulse starts at the step's instant
  if (step.pulse !== undefined) s.setPulse(step.pulse);
}

export function restoreView(store: StoreApi<ViewState>, v: ViewSnapshot): void {
  const s = store.getState();
  if (v.camera) s.setCamera(v.camera);
  else if (s.target !== v.target) s.setTarget(v.target);
  store.setState({
    t: v.t,
    rate: v.rate,
    paused: v.paused,
    layers: { ...v.layers },
    scale: v.scale,
    pulse: v.pulse,
    selection: v.selection,
  });
}
