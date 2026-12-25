import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Matrix4,
  PerspectiveCamera,
  Points,
  PointsMaterial,
} from "three";
import { viewStore } from "../../app/store/view";
import {
  behindSphere,
  bodyPriority,
  declutter,
  LABEL_OFFSET_PX,
  markerShown,
  pixelRadius,
  project,
} from "../../core/labels/declutter";
import type { BodyFrame } from "../bodies/Bodies";
import { CATALOG_BY_ID } from "../../app/catalog";
import { LANDING_BODY, SCENE_OBJECTS, objectIndex } from "../bodies/positions";
import { isExoHostId, planetsOf } from "../../core/exoplanets";
import { satelliteShown } from "../satellites/satellites";
import { facesCamera, groundMarkerPull, landingShown } from "../../core/landings";
import { cameraFade } from "../stars/Gaia";
import { drawnRadiusKm } from "../spacecraft/model";
import { colourOf } from "../colours";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import type { ScreenFrame } from "./screen";

// VN-SCN-003: constant-size markers (one Points draw call, round sprites) for every body whose disc is too small to
// see, and the label layout: project each body, declutter by priority, move the DOM labels. Runs after the camera.
// T-144 (VN-EXT-032): the neighbour stars are placed for picking only while their rings show (the stars layer, the
// camera out past the heliopause); their rings and labels are drawn by NeighbourStars, so here they get neither.
// T-108 (VN-EXT-014): with the exoplanets layer on, the exoplanet hosts are placed too, at any distance (ExoHosts draws
// their rings); the star field's hosts only then.

/** Marker diameter, px. */
export const MARKER_SIZE_PX = 7;

/** A white antialiased disc for point markers. */
export function discTexture(size = 32): DataTexture {
  const data = new Uint8Array(size * size * 4);
  const r = size / 2;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r);
      const a = Math.max(0, Math.min(1, r - d)); // one pixel of antialiasing at the rim
      const o = 4 * (y * size + x);
      data[o] = data[o + 1] = data[o + 2] = 255;
      data[o + 3] = Math.round(a * 255);
    }
  const t = new DataTexture(data, size, size);
  t.needsUpdate = true;
  return t;
}

export function Markers({ frame, screen }: { frame: BodyFrame; screen: ScreenFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const size = useThree((s) => s.size);
  const n = SCENE_OBJECTS.length;

  const points = useMemo(() => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(3 * n), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(3 * n), 3));
    geometry.setDrawRange(0, 0);
    const material = new PointsMaterial({
      size: MARKER_SIZE_PX,
      sizeAttenuation: false,
      vertexColors: true,
      map: discTexture(),
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
    });
    const p = new Points(geometry, material);
    p.frustumCulled = false;
    p.renderOrder = 1;
    return p;
  }, [n]);
  useEffect(
    () => () => {
      points.geometry.dispose();
      const m = points.material as PointsMaterial;
      m.map?.dispose();
      m.dispose();
    },
    [points],
  );

  const scratch = useMemo(
    () => ({
      rel: new Float64Array(3 * n),
      viewProj: new Matrix4(),
      pt: { x: 0, y: 0, ok: false },
      colours: SCENE_OBJECTS.map((b) => new Color(CATALOG_BY_ID.get(b.id)?.colour ?? colourOf(b.id))),
      lastShown: new Uint8Array(n),
      earth: objectIndex(399),
      labels: "",
      sun: new Float64Array(3),
      star: Uint8Array.from(SCENE_OBJECTS, (b) => (b.kind === "star" ? 1 : 0)),
      // 1 a named star with planets, 2 a star-field exoplanet host (VN-EXT-014)
      host: Uint8Array.from(SCENE_OBJECTS, (b) =>
        b.kind !== "star" ? 0 : isExoHostId(b.id) ? 2 : planetsOf(b.id) ? 1 : 0,
      ),
      placed: new Uint8Array(n),
      // T-158: the objects drawn as spheres, which can hide others behind their disc
      solid: Uint8Array.from(SCENE_OBJECTS, (b) =>
        b.kind === "body" || b.kind === "moon" || b.kind === "dwarf" || b.kind === "asteroid" ? 1 : 0,
      ),
      discs: new Int32Array(n),
    }),
    [n],
  );

  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const st = viewStore.getState();
    const s = screen.set;
    screen.width = size.width;
    screen.height = size.height;
    camera.updateMatrixWorld();
    scratch.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const fov = (camera.fov * Math.PI) / 180;
    const pos = points.geometry.getAttribute("position") as BufferAttribute;
    const col = points.geometry.getAttribute("color") as BufferAttribute;
    const rel = scratch.rel;
    let k = 0;
    // VN-CAT-007: Earth satellites only while the camera is near Earth (or the satellite is selected).
    const e = scratch.earth;
    const toEarth = frame.ok[e]
      ? Math.hypot(
          frame.world[3 * e]! - rig.cam[0]!,
          frame.world[3 * e + 1]! - rig.cam[1]!,
          frame.world[3 * e + 2]! - rig.cam[2]!,
        )
      : Infinity;
    const stars = st.layers.stars && cameraFade(frame, rig.cam, scratch.sun) > 0;
    for (let i = 0; i < n; i++) {
      screen.marker[i] = 0;
      s.ok[i] = 0;
      // Measured once, while every label is still shown (names do not change; a layout read each frame reflows).
      const span = screen.spans[i];
      if (span && s.w[i] === 0) {
        s.w[i] = span.offsetWidth;
        s.h[i] = span.offsetHeight;
      }
      if (!frame.ok[i]) continue;
      const b = SCENE_OBJECTS[i]!;
      if (b.kind === "satellite" && !satelliteShown(toEarth, st.selection === b.id)) continue;
      // VN-EXT-029: landing sites only while the camera is near their body (or the site is selected)
      let toBody = 0;
      if (b.kind === "landing") {
        const j = LANDING_BODY[i]!;
        toBody = Math.hypot(
          frame.world[3 * j]! - rig.cam[0]!,
          frame.world[3 * j + 1]! - rig.cam[1]!,
          frame.world[3 * j + 2]! - rig.cam[2]!,
        );
        if (!landingShown(toBody, frame.radius[j]!, st.selection === b.id)) continue;
        if (!facesCamera(frame.world, 3 * i, frame.world, 3 * j, rig.cam)) continue;
      }
      // VN-EXT-015: comets are a layer; a selected comet is shown anyway
      if (b.kind === "comet" && !st.layers.comets && st.selection !== b.id) continue;
      if (b.kind === "dwarf" && !st.layers.dwarfs && st.selection !== b.id) continue; // VN-SCN-008
      if (b.kind === "asteroid" && !st.layers.asteroids && st.selection !== b.id) continue; // T-185
      if (b.kind === "star") {
        const h = scratch.host[i]!;
        const exo = st.layers.exoplanets && h > 0;
        if (h === 2 ? !exo : !(stars || exo)) continue;
      }
      toCamera(frame.world, rig.cam, rel, 3 * i, 3 * i);
      const x = rel[3 * i]!;
      const y = rel[3 * i + 1]!;
      const z = rel[3 * i + 2]!;
      const p = project(scratch.viewProj.elements, x, y, z, size.width, size.height, scratch.pt);
      if (!p.ok) continue;
      s.x[i] = p.x;
      s.y[i] = p.y;
      s.ok[i] = 1;
      s.priority[i] =
        b.kind === "body"
          ? bodyPriority(b.id, st.selection === b.id)
          : (CATALOG_BY_ID.get(b.id)?.priority ?? 0) + (st.selection === b.id ? 1000 : 0);
      const dist = Math.hypot(x, y, z);
      // VN-CAT-006: within model range a spacecraft is drawn at least icon-sized, and its marker gives way to it.
      const drawn =
        b.kind === "spacecraft" || b.kind === "satellite"
          ? drawnRadiusKm(dist, fov, size.height, b.radiusKm)
          : b.kind === "landing"
            ? 0 // VN-EXT-029: a point on the ground, always a marker
            : frame.radius[i]!; // VN-SCL-002: drawn radius
      screen.radiusPx[i] = pixelRadius(drawn, dist, fov, size.height);
      if (st.layers.markers && markerShown(screen.radiusPx[i]!) && scratch.star[i] === 0) {
        screen.marker[i] = 1;
        // D-061: a marker on the ground is not cut by the ground beside it
        const f = b.kind === "landing" ? groundMarkerPull(dist, toBody, frame.radius[LANDING_BODY[i]!]!) : 1;
        pos.setXYZ(k, f * x, f * y, f * z);
        const c = scratch.colours[i]!;
        col.setXYZ(k, c.r, c.g, c.b);
        k++;
      }
    }
    points.geometry.setDrawRange(0, k);

    // T-158 (D-030): an object behind a drawn body's disc gets no label and is not picked, like its marker (which
    // the depth test hides). The discs are the few bodies drawn larger than a marker.
    let nd = 0;
    for (let j = 0; j < n; j++)
      if (scratch.solid[j] && s.ok[j] && Number.isFinite(screen.radiusPx[j]!) && !markerShown(screen.radiusPx[j]!))
        scratch.discs[nd++] = j;
    if (nd > 0)
      for (let i = 0; i < n; i++) {
        if (!s.ok[i]) continue;
        for (let q = 0; q < nd; q++) {
          const j = scratch.discs[q]!;
          if (j !== i && behindSphere(rel, i, j, frame.radius[j]!)) {
            s.ok[i] = 0;
            break;
          }
        }
      }
    pos.needsUpdate = true;
    col.needsUpdate = true;

    // the stars take no part in the label layout, and stay pickable
    const placed = scratch.placed;
    for (let i = 0; i < n; i++) {
      placed[i] = scratch.star[i]! & s.ok[i]!;
      if (placed[i]) s.ok[i] = 0;
    }
    declutter(s, n, size.width, size.height);
    for (let i = 0; i < n; i++)
      if (placed[i]) {
        s.ok[i] = 1;
        s.shown[i] = 0;
      }
    let changed = false;
    for (let i = 0; i < n; i++) {
      const on = st.layers.labels && s.shown[i] === 1;
      const span = screen.spans[i];
      // VN-EPH-011: the "(illustrative orbit)" tag follows the frame; the label is measured again when it changes.
      const tag = SCENE_OBJECTS[i]!.kind !== "body" ? (span?.lastElementChild as HTMLElement | null) : null;
      if (tag && tag.hidden !== (frame.illustrative[i] === 0)) {
        tag.hidden = frame.illustrative[i] === 0;
        s.w[i] = 0;
        changed = true;
      }
      if (span) {
        if (on) span.style.transform = `translate(${s.x[i]! + LABEL_OFFSET_PX}px, ${s.y[i]! - s.h[i]! / 2}px)`;
        if (span.hidden === on) span.hidden = !on;
      }
      if ((on ? 1 : 0) !== scratch.lastShown[i]) {
        scratch.lastShown[i] = on ? 1 : 0;
        changed = true;
      }
    }
    // For e2e specs: the names of the labels shown, in body order (rebuilt only when the set changes).
    if (changed) {
      scratch.labels = SCENE_OBJECTS.filter((_, i) => scratch.lastShown[i])
        .map((b) => b.name)
        .join(",");
      canvas.dataset.labels = scratch.labels;
      // For e2e specs: the spacecraft drawn on an illustrative orbit (VN-EPH-011).
      canvas.dataset.illustrative = SCENE_OBJECTS.filter((_, i) => frame.illustrative[i])
        .map((b) => b.name)
        .join(",");
    }
  }, PRIORITY.objects);

  return <primitive object={points} />;
}
