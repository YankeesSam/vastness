import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BufferAttribute, BufferGeometry, Group, Line, LineBasicMaterial, Points, PointsMaterial } from "three";
import { loadTraverse, traverseCache } from "../../app/assets/traverse";
import { viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import { facesCamera, groundMarkerPull, landingById, landingShown } from "../../core/landings";
import { bodyToEcliptic } from "../../core/rotation";
import { bodyFixedUnit, createRoverState, roverAt, TRAVERSE_SITES, type Traverse } from "../../core/traverse";
import type { BodyFrame } from "../bodies/Bodies";
import { LANDING_BODY, objectIndex } from "../bodies/positions";
import { discTexture, MARKER_SIZE_PX } from "../labels/Markers";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-140 (VN-EXT-031): each rover's published path, drawn on its body's surface up to the simulation time, with the
// rover at its interpolated position. Loaded when the rover's body is near the camera (as its landing marker is) or
// the site is selected. Points are fixed in the body frame and turned with it each frame; positions are taken
// relative to the camera in float64 before they go to the GPU (ADR-0004). The rover's point is a marker: it goes with
// the Markers layer, hides on the far side, and is drawn clear of the ground beside it (D-061).

const PATH_COLOUR = 0x7dffa8;
const ROVER_COLOUR = 0xffffff;

interface Slot {
  site: number;
  name: string;
  index: number;
  body: number;
  line: Line<BufferGeometry, LineBasicMaterial>;
  pos: BufferAttribute | null;
  unit: Float64Array | null;
  tr: Traverse | null;
}

export function Traverses({ frame }: { frame: BodyFrame }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const parts = useMemo(() => {
    const g = new Group();
    g.name = "traverses";
    const slots: Slot[] = TRAVERSE_SITES.map((site) => {
      const index = objectIndex(site);
      const line = new Line(
        new BufferGeometry(),
        new LineBasicMaterial({ color: PATH_COLOUR, transparent: true, opacity: 0.9, depthWrite: false }),
      );
      line.frustumCulled = false;
      line.visible = false;
      g.add(line);
      return {
        site,
        name: landingById(site)?.name ?? String(site),
        index,
        body: index >= 0 ? LANDING_BODY[index]! : -1,
        line,
        pos: null,
        unit: null,
        tr: null,
      };
    });
    const roverPos = new BufferAttribute(new Float32Array(3 * slots.length), 3);
    const rovers = new Points(
      new BufferGeometry().setAttribute("position", roverPos),
      new PointsMaterial({
        color: ROVER_COLOUR,
        size: MARKER_SIZE_PX,
        sizeAttenuation: false,
        map: discTexture(),
        transparent: true,
        alphaTest: 0.05,
        depthWrite: false,
      }),
    );
    rovers.frustumCulled = false;
    rovers.renderOrder = 1; // as the markers
    g.add(rovers);
    return { g, slots, rovers, roverPos };
  }, []);
  useEffect(
    () => () => {
      for (const s of parts.slots) {
        s.line.geometry.dispose();
        s.line.material.dispose();
      }
      parts.rovers.geometry.dispose();
      parts.rovers.material.map?.dispose();
      parts.rovers.material.dispose();
    },
    [parts],
  );
  const s = useMemo(
    () => ({
      axes: new Float64Array(9),
      ecl: new Float64Array(3),
      sc: new Float64Array(3),
      fixed: new Float64Array(3),
      at: new Float64Array(3),
      rover: createRoverState(),
      label: "",
    }),
    [],
  );

  useFrame(() => {
    const st = viewStore.getState();
    const cam = rig.cam;
    const w = frame.world;
    let nRovers = 0;
    const shown: string[] = [];
    for (const slot of parts.slots) {
      slot.line.visible = false;
      const b = slot.body;
      if (b < 0 || !frame.ok[b]) continue;
      const toBody = Math.hypot(w[3 * b]! - cam[0]!, w[3 * b + 1]! - cam[1]!, w[3 * b + 2]! - cam[2]!);
      if (!landingShown(toBody, frame.radius[b]!, st.selection === slot.site)) continue;
      if (!slot.tr) {
        const tr = traverseCache.get(slot.site);
        if (!tr) {
          loadTraverse(slot.site).catch((e: unknown) => console.error("traverse:", e));
          continue;
        }
        const n = tr.lat.length;
        slot.tr = tr;
        slot.unit = new Float64Array(3 * n);
        for (let j = 0; j < n; j++) bodyFixedUnit(tr.lat[j]!, tr.lon[j]!, slot.unit, 3 * j);
        slot.pos = new BufferAttribute(new Float32Array(3 * (n + 1)), 3);
        slot.line.geometry.setAttribute("position", slot.pos);
      }
      const tr = slot.tr;
      const r = roverAt(tr, st.t, s.rover);
      const bodyId = landingById(slot.site)!.body;
      if (r.index < 0 || !bodyToEcliptic(bodyId, st.t, s.axes)) continue;
      // VN-SCL-002: on the drawn surface (scaled with the drawn radius in exaggerated scale)
      const R = frame.radius[b]!;
      const put = (ux: number, uy: number, uz: number, k: number, attr: BufferAttribute) => {
        const a = s.axes;
        for (let c = 0; c < 3; c++) s.ecl[c] = R * (a[3 * c]! * ux + a[3 * c + 1]! * uy + a[3 * c + 2]! * uz);
        sceneFromEcliptic(s.ecl, s.sc);
        attr.setXYZ(
          k,
          w[3 * b]! + s.sc[0]! - cam[0]!,
          w[3 * b + 1]! + s.sc[1]! - cam[1]!,
          w[3 * b + 2]! + s.sc[2]! - cam[2]!,
        );
      };
      const u = slot.unit!;
      for (let j = 0; j <= r.index; j++) put(u[3 * j]!, u[3 * j + 1]!, u[3 * j + 2]!, j, slot.pos!);
      bodyFixedUnit(r.lat, r.lon, s.fixed);
      put(s.fixed[0]!, s.fixed[1]!, s.fixed[2]!, r.index + 1, slot.pos!);
      // the last put left the rover's offset from the body's centre in s.sc
      for (let c = 0; c < 3; c++) s.at[c] = w[3 * b + c]! + s.sc[c]!;
      if (st.layers.markers && facesCamera(s.at, 0, w, 3 * b, cam)) {
        const x = s.at[0]! - cam[0]!;
        const y = s.at[1]! - cam[1]!;
        const z = s.at[2]! - cam[2]!;
        const f = groundMarkerPull(Math.hypot(x, y, z), toBody, R);
        parts.roverPos.setXYZ(nRovers++, f * x, f * y, f * z);
      }
      slot.pos!.needsUpdate = true;
      slot.line.geometry.setDrawRange(0, r.index + 2);
      slot.line.visible = true;
      shown.push(`${slot.name}:${r.index + 1}`);
    }
    parts.roverPos.needsUpdate = true;
    parts.rovers.geometry.setDrawRange(0, nRovers);
    parts.rovers.visible = nRovers > 0;
    // For e2e specs: each rover drawn and how many of its waypoints are behind it, "Curiosity:812,Perseverance:300".
    const label = shown.join(",");
    if (label !== s.label) {
      s.label = label;
      canvas.dataset.traverse = label;
    }
  }, PRIORITY.objects);

  return <primitive object={parts.g} />;
}
