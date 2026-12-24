import { createContext, useContext } from "react";
import type { RideView } from "../core/camera/boresight";
import { VERTICAL_FOV_DEG } from "../core/camera/presets";
import { createOrbit, type OrbitState } from "../core/camera/orbit";

// The camera rig: mutable per-frame camera state in float64 world km (scene frame, y-up). Not in the view store:
// it changes every frame and nothing in the DOM renders from it.

export interface Rig {
  /** Camera position, world km. */
  readonly cam: Float64Array;
  /** The point the camera looks at, world km. */
  readonly focus: Float64Array;
  /** Distance, azimuth and elevation of the camera about the focus (VN-CAM-001). */
  readonly orbit: OrbitState;
  /** Horizons ID whose position the focus follows (VN-CAM-003), or null for a fixed point. */
  follow: number | null;
  /**
   * VN-CAM-007: while riding along, the screen's up (scene axes, unit) and the vertical field of view, degrees; the
   * camera then sits on the spacecraft (cam) and looks at focus along the boresight; views are every
   * instrument's field of view (scene axes), main the one looked along. Null otherwise.
   */
  ride: { up: Float64Array; fovDeg: number; views: RideView[]; main: number } | null;
}

/** The vertical field of view drawn now, radians: the ride's while riding along (VN-CAM-007), else the usual one. */
export const viewFov = (rig: Rig): number => ((rig.ride?.fovDeg ?? VERTICAL_FOV_DEG) * Math.PI) / 180;

export function createRig(distance = 2e4, follow: number | null = 399): Rig {
  return {
    cam: new Float64Array([0, 0, distance]),
    focus: new Float64Array(3),
    orbit: createOrbit(distance, 0, (20 * Math.PI) / 180),
    follow,
    ride: null,
  };
}

export const RigContext = createContext<Rig | null>(null);

export function useRig(): Rig {
  const rig = useContext(RigContext);
  if (!rig) throw new Error("useRig outside a RigContext");
  return rig;
}
