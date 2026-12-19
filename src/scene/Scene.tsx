import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { viewShift } from "../core/camera/offset";
import { viewInsets } from "./camera/insets";
import { clipPlanes, toCamera } from "./origin";
import { useRig } from "./rig";

// VN-SCN-004, VN-CAM-004: frame order. Negative priorities run in order before R3F renders (a positive one would
// take over rendering): the clock, then the body states, then the camera rig, then the camera at the origin, then the objects.
/** VN-CAM-007: riding along, the clip planes are set as for a focus this far (near 0.1 km: the craft's own model is cut). */
export const RIDE_DEPTH_KM = 1e5;

export const PRIORITY = { clock: -5, states: -4, rig: -3, camera: -2, objects: -1 } as const;

/**
 * The three.js camera stays at the render origin, looks at the focus (camera-relative), and its near and far
 * planes follow the focus distance (VN-CAM-004). Writes into preallocated objects only.
 */
export function OriginCamera() {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const canvas = useThree((s) => s.gl.domElement);
  const scratch = useMemo(
    () => ({
      look: new Vector3(),
      rel: new Float64Array(3),
      planes: { near: 0, far: 0 },
      shift: { x: 0, y: 0 },
      fov: camera instanceof PerspectiveCamera ? camera.fov : 50,
    }),
    [camera],
  );
  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    camera.position.set(0, 0, 0);
    toCamera(rig.focus, rig.cam, scratch.rel);
    scratch.look.set(scratch.rel[0]!, scratch.rel[1]!, scratch.rel[2]!);
    // VN-CAM-007: riding along, the instrument's +Y is up and the field narrows to its fields of view
    const ride = rig.ride;
    if (ride) camera.up.set(ride.up[0]!, ride.up[1]!, ride.up[2]!);
    else camera.up.set(0, 1, 0);
    camera.lookAt(scratch.look);
    const p = clipPlanes(ride ? RIDE_DEPTH_KM : rig.orbit.distance, scratch.planes);
    const fov = ride ? ride.fovDeg : scratch.fov;
    if (camera.near !== p.near || camera.far !== p.far || camera.fov !== fov) {
      camera.near = p.near;
      camera.far = p.far;
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    // VN-UI-001 (T-151, D-025): the target sits in the centre of the area the panels leave free
    const { width: w, height: h } = size;
    const s = viewShift(viewInsets, w, h, scratch.shift);
    const x = Math.round(-s.x);
    const y = Math.round(-s.y);
    const v = camera.view;
    const want = x !== 0 || y !== 0;
    if (want && (!v || !v.enabled || v.offsetX !== x || v.offsetY !== y || v.fullWidth !== w || v.fullHeight !== h)) {
      camera.setViewOffset(w, h, x, y, w, h);
      canvas.dataset.viewShift = `${-x},${-y}`; // for e2e specs: the image shift, px
    } else if (!want && v?.enabled) {
      camera.clearViewOffset();
      canvas.dataset.viewShift = "0,0";
    }
  }, PRIORITY.camera);
  return null;
}
