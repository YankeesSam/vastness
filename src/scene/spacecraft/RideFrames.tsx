import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments } from "three";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-258 (VN-CAM-007): riding along, each instrument's field of view is drawn as a frame through its corners (from its
// SPICE IK kernel). The camera sits at the render origin, so a corner direction times a distance is already
// camera-relative; the frames are drawn over everything. The one looked along is brighter.

/** Corners drawn at this distance, km (beyond the ride's near plane, 0.1 km). */
const FRAME_KM = 10;
const MAX_FRAMES = 4;
const MAX_CORNERS = 16;

export function RideFrames() {
  const rig = useRig();
  const lines = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(MAX_FRAMES * MAX_CORNERS * 6), 3));
    g.setAttribute("color", new BufferAttribute(new Float32Array(MAX_FRAMES * MAX_CORNERS * 6), 3));
    g.setDrawRange(0, 0);
    const m = new LineBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, transparent: true });
    const l = new LineSegments(g, m);
    l.frustumCulled = false;
    l.renderOrder = 20;
    l.name = "ride-frames";
    return l;
  }, []);
  useEffect(
    () => () => {
      lines.geometry.dispose();
      lines.material.dispose();
    },
    [lines],
  );
  useFrame(() => {
    const ride = rig.ride;
    const g = lines.geometry;
    if (!ride) {
      if (g.drawRange.count !== 0) g.setDrawRange(0, 0);
      lines.visible = false;
      return;
    }
    const pos = g.getAttribute("position") as BufferAttribute;
    const col = g.getAttribute("color") as BufferAttribute;
    const p = pos.array as Float32Array;
    const c = col.array as Float32Array;
    let v = 0;
    ride.views.slice(0, MAX_FRAMES).forEach((view, f) => {
      const n = Math.min(view.corners.length / 3, MAX_CORNERS);
      const bright = f === ride.main ? 1 : 0.55;
      for (let i = 0; i < n; i++) {
        for (const k of [i, (i + 1) % n]) {
          for (let a = 0; a < 3; a++) p[3 * v + a] = view.corners[3 * k + a]! * FRAME_KM;
          c[3 * v] = bright;
          c[3 * v + 1] = 0.85 * bright;
          c[3 * v + 2] = 0.3 * bright;
          v++;
        }
      }
    });
    g.setDrawRange(0, v);
    pos.needsUpdate = true;
    col.needsUpdate = true;
    lines.visible = true;
  }, PRIORITY.objects);
  return <primitive object={lines} />;
}
