import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createViewStore, type ViewState } from "../store/view";
import { setCameraSource } from "../store/url-sync";
import type { FragmentCamera } from "../../core/share/fragment";
import type { StoreApi } from "zustand/vanilla";
import { applyStep, restoreView, snapshotView, type TourStep } from "./tour";
import { Tour } from "./Tour";
import { TOUR_STEPS } from "./steps";

// VN-SCL-006: the "How vast is it?" overlay engine. Steps drive the camera, time and layers; the tour is skippable
// (Skip or Escape puts the view back as it was) and keyboard-operable (Tab to its buttons; arrow keys and Page
// Up/Down step while focus is in the tour).

const T0 = 1e8;
const CAM: FragmentCamera = { target: 10, distanceKm: 5e8, azimuth: 0.5, elevation: 0.3 };
const STEPS: TourStep[] = [
  {
    id: "sun",
    title: "Light leaves the Sun",
    body: "A pulse at the speed of light.",
    camera: CAM,
    time: { t: 2e8, rate: 60, paused: false },
    layers: { orbits: true, trails: false },
    pulse: 10,
  },
  { id: "earth", title: "It reaches Earth", body: "Eight minutes later.", target: 399, layers: { labels: false } },
  { id: "scale", title: "Planets beside the gaps", body: "Exaggerated.", scale: "exaggerated", select: 599 },
];

let store: StoreApi<ViewState>;
beforeEach(() => {
  store = createViewStore({ t: T0, target: 399 });
  store.getState().setRate(1);
});
afterEach(() => {
  cleanup();
  setCameraSource(null);
});

describe("tour engine", () => {
  it("VN-SCL-006: a step places the camera, sets time, rate and layers and sends a pulse at the step's time", () => {
    applyStep(store, STEPS[0]!);
    const s = store.getState();
    expect(s.cameraRequest).toEqual(CAM);
    expect(s.target).toBe(10);
    expect(s.t).toBe(2e8);
    expect(s.rate).toBe(60);
    expect(s.paused).toBe(false);
    expect(s.layers.orbits).toBe(true);
    expect(s.layers.trails).toBe(false);
    expect(s.layers.labels).toBe(true); // untouched
    expect(s.pulse).toEqual({ origin: 10, t0: 2e8 });
  });

  it("VN-SCL-006: a step can fly to a target, select an object and switch the scale", () => {
    const seq = store.getState().targetSeq;
    applyStep(store, STEPS[1]!);
    expect(store.getState().target).toBe(399);
    expect(store.getState().targetSeq).toBe(seq + 1);
    applyStep(store, STEPS[2]!);
    expect(store.getState().scale).toBe("exaggerated");
    expect(store.getState().selection).toBe(599);
  });

  it("VN-SCL-006: restoring a snapshot puts back time, rate, layers, scale, pulse, selection and the camera", () => {
    const before: FragmentCamera = { target: 399, distanceKm: 4e4, azimuth: 1, elevation: 0.2 };
    setCameraSource(() => before);
    store.getState().select(301);
    const snap = snapshotView(store);
    for (const st of STEPS) applyStep(store, st);
    restoreView(store, snap);
    const s = store.getState();
    expect(s.t).toBe(T0);
    expect(s.rate).toBe(1);
    expect(s.layers.trails).toBe(true);
    expect(s.layers.labels).toBe(true);
    expect(s.scale).toBe("true");
    expect(s.pulse).toBeNull();
    expect(s.selection).toBe(301);
    expect(s.cameraRequest).toEqual(before);
  });
});

describe("tour overlay", () => {
  const open = () => {
    let closed = 0;
    render(<Tour steps={STEPS} store={store} onClose={() => closed++} />);
    return () => closed;
  };

  it("VN-SCL-006: shows the first step, applies it, and Next and Back walk the steps", () => {
    open();
    const dialog = screen.getByRole("dialog", { name: /how vast is it/i });
    expect(dialog.textContent).toContain("Light leaves the Sun");
    expect(dialog.textContent).toContain("1 of 3");
    expect(store.getState().t).toBe(2e8);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Next" }));
    expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(dialog.textContent).toContain("It reaches Earth");
    expect(dialog.textContent).toContain("2 of 3");
    expect(store.getState().layers.labels).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(dialog.textContent).toContain("Light leaves the Sun");
  });

  it("VN-SCL-006: Skip closes the tour and puts the view back as it was", () => {
    const closed = open();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: /skip/i }));
    expect(closed()).toBe(1);
    expect(store.getState().t).toBe(T0);
    expect(store.getState().layers.labels).toBe(true);
    expect(store.getState().pulse).toBeNull();
  });

  it("VN-SCL-006: the last step's Done closes the tour and leaves its view to explore", () => {
    const closed = open();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(closed()).toBe(1);
    expect(store.getState().scale).toBe("exaggerated");
  });

  it("VN-SCL-006, VN-ACC-001: Escape skips (and is marked handled, so the camera keeps its follow)", () => {
    const closed = open();
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    act(() => {
      document.body.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(true);
    expect(closed()).toBe(1);
    expect(store.getState().t).toBe(T0);
  });

  it("VN-SCL-006, VN-ACC-001: arrow keys and Page Up/Down step while focus is in the tour, and are marked handled", () => {
    open();
    const dialog = screen.getByRole("dialog");
    const next = screen.getByRole("button", { name: "Next" });
    const right = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
    act(() => {
      next.dispatchEvent(right);
    });
    expect(right.defaultPrevented).toBe(true);
    expect(dialog.textContent).toContain("2 of 3");
    fireEvent.keyDown(document.activeElement!, { key: "PageDown" });
    expect(dialog.textContent).toContain("3 of 3");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    expect(dialog.textContent).toContain("2 of 3");
    fireEvent.keyDown(document.activeElement!, { key: "PageUp" });
    expect(dialog.textContent).toContain("1 of 3");
  });

  it("VN-SCL-006: arrow keys outside the tour are left to the camera", () => {
    open();
    const e = new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true });
    act(() => {
      document.body.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
    expect(screen.getByRole("dialog").textContent).toContain("1 of 3");
  });
});

describe("tour steps", () => {
  it("VN-SCL-006: the shipped tour has steps with unique ids, a title and text each", () => {
    expect(TOUR_STEPS.length).toBeGreaterThan(1);
    expect(new Set(TOUR_STEPS.map((s) => s.id)).size).toBe(TOUR_STEPS.length);
    for (const s of TOUR_STEPS) expect(s.title.length * s.body.length).toBeGreaterThan(0);
  });
});
