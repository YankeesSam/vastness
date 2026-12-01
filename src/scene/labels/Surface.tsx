import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { Matrix4, PerspectiveCamera } from "three";
import { NAMED_BODIES, namesFor } from "../../app/assets/names";
import { viewStore } from "../../app/store/view";
import { createLabelSet, declutter, pixelRadius, project } from "../../core/labels/declutter";
import { createVisibleNames, MIN_BODY_PX, visibleNames } from "../../core/names/surface";
import { bodyToEcliptic } from "../../core/rotation";
import type { BodyFrame } from "../bodies/Bodies";
import { DRAWN_BODIES } from "../bodies/positions";
import { toCamera } from "../origin";
import { useRig } from "../rig";
import { PRIORITY } from "../Scene";

// T-103 (VN-EXT-008): surface feature names on the body nearest in view, turned with it (VN-SCN-009), decluttered
// largest first like the other labels. DOM text from a fixed pool, centred on each feature.

/** Names shown at once. */
export const MAX_NAMES = 30;
/** Candidates considered before overlaps are dropped. */
const CANDIDATES = 120;
/** Text size of a name: 11 px system font, measured average width per character and line height. */
const CHAR_PX = 6.2;
const LINE_PX = 14;

const BODIES = DRAWN_BODIES.flatMap((b, i) =>
  NAMED_BODIES.includes(b.horizonsId) ? [{ i, id: b.horizonsId, radiusKm: b.radiusKm }] : [],
);

export interface NameFrame {
  readonly spans: (HTMLElement | null)[];
}

export function createNameFrame(): NameFrame {
  return { spans: new Array<HTMLElement | null>(MAX_NAMES).fill(null) };
}

export function SurfaceLabels({ names }: { names: NameFrame }) {
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }} data-testid="names">
      {names.spans.map((_, k) => (
        <span
          key={k}
          hidden
          ref={(el) => {
            names.spans[k] = el;
          }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            font: "italic 11px/1.25 system-ui, sans-serif",
            color: "#ffe9c4",
            textShadow: "0 0 3px #000, 0 0 2px #000, 0 0 1px #000",
            whiteSpace: "nowrap",
            willChange: "transform",
          }}
        />
      ))}
    </div>
  );
}

export function SurfaceNamesLayer({ frame, names }: { frame: BodyFrame; names: NameFrame }) {
  const rig = useRig();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const size = useThree((s) => s.size);
  const x = useMemo(
    () => ({
      rel: new Float64Array(3),
      best: new Float64Array(3),
      axes: new Float64Array(9),
      viewProj: new Matrix4(),
      pt: { x: 0, y: 0, ok: false },
      found: createVisibleNames(CANDIDATES),
      set: createLabelSet(CANDIDATES),
      text: new Array<string>(MAX_NAMES).fill(""),
      shown: "",
    }),
    [],
  );

  useFrame(() => {
    if (!(camera instanceof PerspectiveCamera)) return;
    const st = viewStore.getState();
    const fov = (camera.fov * Math.PI) / 180;
    let body: (typeof BODIES)[number] | null = null;
    let bestPx = MIN_BODY_PX;
    if (st.layers.names && st.layers.bodies) {
      for (const b of BODIES) {
        if (!frame.ok[b.i]) continue;
        toCamera(frame.world, rig.cam, x.rel, 3 * b.i);
        const d = Math.hypot(x.rel[0]!, x.rel[1]!, x.rel[2]!);
        const px = pixelRadius(frame.radius[b.i]!, d, fov, size.height);
        if (px >= bestPx) {
          bestPx = px;
          body = b;
          x.best.set(x.rel);
        }
      }
    }
    const list = body ? namesFor(body.id) : null;
    x.found.count = 0;
    if (body && list && bodyToEcliptic(body.id, st.t, x.axes)) {
      // pixels per radian at the view centre (perspective: the screen is flat)
      const pxPerRad = size.height / (2 * Math.tan(fov / 2));
      visibleNames(list, x.axes, x.best, frame.radius[body.i]!, body.radiusKm, pxPerRad, x.found);
      camera.updateMatrixWorld();
      x.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }
    const s = x.set;
    const n = x.found.count;
    for (let k = 0; k < n; k++) {
      const o = 3 * k;
      const p = project(
        x.viewProj.elements,
        x.found.pos[o]!,
        x.found.pos[o + 1]!,
        x.found.pos[o + 2]!,
        size.width,
        size.height,
        x.pt,
      );
      s.ok[k] = p.ok ? 1 : 0;
      s.x[k] = p.x;
      s.y[k] = p.y;
      s.w[k] = list!.names[x.found.index[k]!]!.length * CHAR_PX;
      s.h[k] = LINE_PX;
      s.priority[k] = -k; // largest first
    }
    declutter(s, n, size.width, size.height, MAX_NAMES);
    let used = 0;
    for (let k = 0; k < n && used < MAX_NAMES; k++) {
      if (!s.shown[k]) continue;
      const span = names.spans[used];
      const text = list!.names[x.found.index[k]!]!;
      if (span) {
        if (x.text[used] !== text) {
          span.textContent = text;
          x.text[used] = text;
        }
        span.style.transform = `translate(${s.x[k]!}px, ${s.y[k]!}px) translate(-50%, -50%)`;
        if (span.hidden) span.hidden = false;
      }
      used++;
    }
    for (let k = used; k < MAX_NAMES; k++) {
      const span = names.spans[k];
      if (span && !span.hidden) span.hidden = true;
    }
    // For e2e specs: the names shown.
    let shown = "";
    for (let k = 0; k < used; k++) shown = shown ? `${shown},${x.text[k]!}` : x.text[k]!;
    if (shown !== x.shown) {
      x.shown = shown;
      canvas.dataset.names = shown;
    }
  }, PRIORITY.objects);
  return null;
}
