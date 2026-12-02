import { useEffect, useRef, useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { ViewState } from "../store/view";
import { applyStep, restoreView, snapshotView, type TourStep } from "./tour";
import styles from "./Tour.module.css";

// VN-SCL-006: the "How vast is it?" overlay. A non-modal panel over the view: each step's text with Back, Next (Done
// on the last) and Skip. Opening snapshots the view; Skip or Escape puts it back, Done leaves the last step's view to
// explore. Keyboard (VN-ACC-001): focus starts on Next; arrow keys and Page Up/Down step while focus is in the panel
// (elsewhere they stay the camera's); Escape is caught in the capture phase and marked handled, as the dialogs do.

const NEXT_KEYS = new Set(["ArrowRight", "ArrowDown", "PageDown"]);
const BACK_KEYS = new Set(["ArrowLeft", "ArrowUp", "PageUp"]);

export function Tour({
  steps,
  store,
  onClose,
}: {
  steps: readonly TourStep[];
  store: StoreApi<ViewState>;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [snapshot] = useState(() => snapshotView(store));
  const panel = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const last = index === steps.length - 1;
  const step = steps[index]!;

  useEffect(() => applyStep(store, step), [store, step]);

  const skip = () => {
    restoreView(store, snapshot);
    onClose();
  };
  const go = (to: number) => setIndex(Math.max(0, Math.min(steps.length - 1, to)));

  const live = useRef({ skip, go, index });
  live.current = { skip, go, index };
  useEffect(() => {
    const before = document.activeElement;
    nextRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { skip, go, index } = live.current;
      if (e.key === "Escape") {
        e.preventDefault();
        skip();
        return;
      }
      if (!(e.target instanceof Node) || !panel.current?.contains(e.target)) return;
      const d = NEXT_KEYS.has(e.key) ? 1 : BACK_KEYS.has(e.key) ? -1 : 0;
      if (d === 0) return;
      e.preventDefault();
      e.stopPropagation();
      go(index + d);
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);

  return (
    <div ref={panel} className={styles.tour} role="dialog" aria-modal="false" aria-labelledby="tour-title">
      <p className={styles.kicker}>
        <span id="tour-title">How vast is it?</span>{" "}
        <span className={styles.count}>
          {index + 1} of {steps.length}
        </span>
      </p>
      <div aria-live="polite">
        <h2 className={styles.heading}>{step.title}</h2>
        <p className={styles.body}>{step.body}</p>
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.skip} onClick={skip}>
          Skip tour
        </button>
        <button type="button" disabled={index === 0} onClick={() => go(index - 1)}>
          Back
        </button>
        {last ? (
          <button ref={nextRef} type="button" className={styles.primary} onClick={onClose}>
            Done
          </button>
        ) : (
          <button ref={nextRef} type="button" className={styles.primary} onClick={() => go(index + 1)}>
            Next
          </button>
        )}
      </div>
    </div>
  );
}
