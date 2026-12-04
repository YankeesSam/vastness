import { useFrame, useThree } from "@react-three/fiber";
import { useMemo } from "react";
import { Matrix4, PerspectiveCamera } from "three";
import { viewStore } from "../../app/store/view";
import { createLabelSet, declutter, LABEL_OFFSET_PX, project, type LabelSet } from "../../core/labels/declutter";
import { PRIORITY } from "../Scene";

// VN-EXT-025..027: labels for things beyond the planets (heliosphere and Oort cloud shells, named neighbour stars,
// the nearest black hole). Each layer pushes its labels for this frame as camera-relative scene positions (km); the
// DeepLabelsLayer, mounted after them, projects, declutters by priority and writes a fixed pool of DOM spans
// (VN-ACC-002: real text). Shown with the labels layer.

/** Labels shown at once. */
export const MAX_DEEP = 64;
/** 11 px system font: measured average width per character, and line height. */
const CHAR_PX = 6.2;
const LINE_PX = 14;

export interface DeepBoard {
  readonly spans: (HTMLElement | null)[];
  /** Pushed this frame. */
  n: number;
  readonly text: string[];
  readonly colour: string[];
  readonly pos: Float64Array;
  readonly priority: Float64Array;
  readonly set: LabelSet;
  /** What each span shows now. */
  readonly shownText: string[];
}

export function createDeepBoard(): DeepBoard {
  return {
    spans: new Array<HTMLElement | null>(MAX_DEEP).fill(null),
    n: 0,
    text: new Array<string>(MAX_DEEP).fill(""),
    colour: new Array<string>(MAX_DEEP).fill(""),
    pos: new Float64Array(3 * MAX_DEEP),
    priority: new Float64Array(MAX_DEEP),
    set: createLabelSet(MAX_DEEP),
    shownText: new Array<string>(MAX_DEEP).fill(""),
  };
}

/** Adds a label at a camera-relative scene position (km) for this frame; higher priority wins overlaps. */
export function pushDeep(
  b: DeepBoard,
  text: string,
  colour: string,
  x: number,
  y: number,
  z: number,
  priority: number,
): void {
  if (b.n >= MAX_DEEP) return;
  const k = b.n++;
  b.text[k] = text;
  b.colour[k] = colour;
  b.pos[3 * k] = x;
  b.pos[3 * k + 1] = y;
  b.pos[3 * k + 2] = z;
  b.priority[k] = priority;
}

export function DeepLabels({ board }: { board: DeepBoard }) {
  return (
    <div
      style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}
      data-testid="deep-labels"
    >
      {board.spans.map((_, k) => (
        <span
          key={k}
          hidden
          ref={(el) => {
            board.spans[k] = el;
          }}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            font: "11px/1.25 system-ui, sans-serif",
            textShadow: "0 0 3px #000, 0 0 2px #000, 0 0 1px #000",
            whiteSpace: "nowrap",
            willChange: "transform",
          }}
        />
      ))}
    </div>
  );
}

/** Mount after every layer that pushes labels (same frame priority, later in the tree, so it runs after them). */
export function DeepLabelsLayer({ board }: { board: DeepBoard }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const x = useMemo(() => ({ viewProj: new Matrix4(), pt: { x: 0, y: 0, ok: false } }), []);

  useFrame(() => {
    const n = viewStore.getState().layers.labels && camera instanceof PerspectiveCamera ? board.n : 0;
    const s = board.set;
    if (n > 0) {
      camera.updateMatrixWorld();
      x.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }
    for (let k = 0; k < n; k++) {
      const p = project(
        x.viewProj.elements,
        board.pos[3 * k]!,
        board.pos[3 * k + 1]!,
        board.pos[3 * k + 2]!,
        size.width,
        size.height,
        x.pt,
      );
      s.ok[k] = p.ok ? 1 : 0;
      s.x[k] = p.x;
      s.y[k] = p.y;
      s.w[k] = board.text[k]!.length * CHAR_PX;
      s.h[k] = LINE_PX;
      s.priority[k] = board.priority[k]!;
    }
    declutter(s, n, size.width, size.height, MAX_DEEP);
    let used = 0;
    for (let k = 0; k < n && used < MAX_DEEP; k++) {
      if (!s.shown[k]) continue;
      const span = board.spans[used];
      const text = board.text[k]!;
      if (span) {
        if (board.shownText[used] !== text) {
          span.textContent = text;
          span.style.color = board.colour[k]!;
          board.shownText[used] = text;
        }
        span.style.transform = `translate(${s.x[k]! + LABEL_OFFSET_PX}px, ${s.y[k]!}px) translate(0, -50%)`;
        if (span.hidden) span.hidden = false;
      }
      used++;
    }
    for (let k = used; k < MAX_DEEP; k++) {
      const span = board.spans[k];
      if (span && !span.hidden) span.hidden = true;
    }
    board.n = 0;
  }, PRIORITY.objects);

  return null;
}
