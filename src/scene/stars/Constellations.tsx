import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  PerspectiveCamera,
  Vector3,
} from "three";
import { loadAsset } from "../../app/assets/loader";
import { useView, viewStore } from "../../app/store/view";
import { sceneFromEcliptic } from "../../core/frames";
import {
  constellationLabels,
  constellationSegments,
  validateConstellations,
  type ConstellationFile,
} from "../../core/sky/constellations";
import type { BodyFrame } from "../bodies/Bodies";
import { pushDeep, type DeepBoard } from "../labels/Deep";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";
import { cameraFade } from "./Gaia";
import { tag } from "./Neighbours";
import { loadStars } from "./Stars";
import { anchorVertices, FIGURE_ANCHOR_DEG, moveVertices, yearsFromTdb } from "../../core/sky/propermotion";
import type { StarSet } from "../../core/sky/stars";

// T-255 (VN-SCN-017): the constellations layer (off by default): the IAU line figures, the boundaries (fainter) and
// the names on the star background (public/stars/constellations.json, src/core/sky/constellations.ts). Like the stars
// they are at infinity: drawn at a fixed distance round the camera, which sits at the render origin, behind
// everything else. Loaded the first time the layer is turned on; fades out with the stars outside the solar system.
// The canvas carries data-constellations with the number of figure segments while they are drawn.
// VN-SCN-023: in the deep-time sky each figure vertex follows its star (the nearest within FIGURE_ANCHOR_DEG), so the
// figures distort over the millennia; the boundaries and names stay, as the IAU defines them in J2000 coordinates.

/** Inside the star sphere (Stars.tsx draws at 1e11 km) so the lines sit over the stars. */
const SKY_RADIUS_KM = 0.9e11;
const FIGURE = 0x7fa6e0;
const BOUNDARY = 0x8c7a4a;
const LABEL_COLOUR = "rgb(150, 180, 230)";
/** Below every object label, so the names give way. */
const LABEL_PRIORITY = -200;

const sc = new Float64Array(3);
function writePositions(seg: Float64Array, pos: Float32Array): void {
  for (let i = 0; i < seg.length; i += 3) {
    sceneFromEcliptic(seg.subarray(i, i + 3), sc);
    pos[i] = sc[0]! * SKY_RADIUS_KM;
    pos[i + 1] = sc[1]! * SKY_RADIUS_KM;
    pos[i + 2] = sc[2]! * SKY_RADIUS_KM;
  }
}

function lines(seg: Float64Array, colour: number, opacity: number): LineSegments<BufferGeometry, LineBasicMaterial> {
  const pos = new Float32Array(seg.length);
  writePositions(seg, pos);
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  // in the opaque pass (like the stars, renderOrder -9) so the bodies cover it; added light
  const m = new LineBasicMaterial({
    color: colour,
    transparent: false,
    blending: AdditiveBlending,
    opacity,
    depthTest: false,
    depthWrite: false,
  });
  const l = new LineSegments(g, m);
  l.frustumCulled = false;
  l.renderOrder = -9;
  return l;
}

/** The layer's data, loaded once and shared with the ground view (src/app/sky/GroundView.tsx). */
let loading: Promise<ConstellationFile> | null = null;
export function loadConstellations(): Promise<ConstellationFile> {
  loading ??= loadAsset("stars/constellations.json").then((buf) =>
    validateConstellations(JSON.parse(new TextDecoder().decode(buf))),
  );
  return loading;
}

export function Constellations({ frame, board }: { frame: BodyFrame; board: DeepBoard }) {
  const rig = useRig();
  const canvas = useThree((s) => s.gl.domElement);
  const camera = useThree((s) => s.camera);
  const on = useView((s) => s.layers.constellations);
  const [file, setFile] = useState<ConstellationFile | null>(null);
  const [stars, setStars] = useState<StarSet | null>(null);
  const rel = useMemo(() => new Float64Array(3), []);
  const fwd = useMemo(() => new Vector3(), []);

  useEffect(() => {
    if (!on || file) return;
    let live = true;
    loadConstellations()
      .then((f) => live && setFile(f))
      .catch((err: unknown) => console.error("constellations:", err));
    loadStars()
      .then((s) => live && setStars(s))
      .catch((err: unknown) => console.error("constellations: stars:", err));
    return () => {
      live = false;
    };
  }, [on, file]);

  const drawn = useMemo(() => {
    if (!file) return null;
    const seg = constellationSegments(file, "lines");
    const figures = lines(seg, FIGURE, 0.55);
    figures.name = "constellation-lines";
    const bounds = lines(constellationSegments(file, "bounds", 1), BOUNDARY, 0.35);
    bounds.name = "constellation-bounds";
    const labels = constellationLabels(file).map((l) => {
      const sc = new Float64Array(3);
      sceneFromEcliptic(l.dir, sc);
      return { name: l.name, at: sc };
    });
    return { figures, bounds, labels, seg, moved: new Float64Array(seg.length), count: seg.length / 6 };
  }, [file]);

  // VN-SCN-023: which star each figure vertex follows (once both files are in)
  const follow = useMemo(
    () => (drawn && stars ? { stars, anchors: anchorVertices(drawn.seg, stars, FIGURE_ANCHOR_DEG), years: NaN } : null),
    [drawn, stars],
  );

  useEffect(() => {
    if (!drawn) return;
    return () => {
      for (const l of [drawn.figures, drawn.bounds]) {
        l.geometry.dispose();
        l.material.dispose();
      }
    };
  }, [drawn]);

  useFrame(() => {
    if (!drawn) return;
    const st = viewStore.getState();
    const fade = st.layers.constellations ? 1 - cameraFade(frame, rig.cam, rel) : 0;
    drawn.figures.visible = drawn.bounds.visible = fade > 0;
    drawn.figures.material.opacity = 0.55 * fade;
    drawn.bounds.material.opacity = 0.35 * fade;
    tag(canvas, "constellations", fade > 0 ? String(drawn.count) : "");
    if (fade <= 0) return;
    const years = Math.round(yearsFromTdb(st.t, st.deepYears));
    if (follow && years !== follow.years) {
      follow.years = years;
      moveVertices(drawn.seg, follow.anchors, follow.stars, years, drawn.moved);
      const attr = drawn.figures.geometry.getAttribute("position") as BufferAttribute;
      writePositions(drawn.moved, attr.array as Float32Array);
      attr.needsUpdate = true;
    }
    if (fade <= 0.3) return;
    camera.getWorldDirection(fwd);
    const fov = camera instanceof PerspectiveCamera ? (camera.fov * Math.PI) / 180 : 1;
    const aspect = camera instanceof PerspectiveCamera ? camera.aspect : 1;
    const cos = Math.cos(Math.atan(Math.tan(fov / 2) * Math.hypot(1, aspect)));
    for (const l of drawn.labels) {
      if (l.at[0]! * fwd.x + l.at[1]! * fwd.y + l.at[2]! * fwd.z < cos) continue;
      pushDeep(
        board,
        l.name,
        LABEL_COLOUR,
        l.at[0]! * SKY_RADIUS_KM,
        l.at[1]! * SKY_RADIUS_KM,
        l.at[2]! * SKY_RADIUS_KM,
        LABEL_PRIORITY,
      );
    }
  }, PRIORITY.objects);

  return drawn ? (
    <>
      <primitive object={drawn.bounds} />
      <primitive object={drawn.figures} />
    </>
  ) : null;
}
