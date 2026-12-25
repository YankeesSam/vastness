import type { StoreApi } from "zustand/vanilla";
import { decodeChallenge, encodeChallenge } from "../../core/share/challenge";
import { decodeFragment, encodeFragment, type FragmentCamera } from "../../core/share/fragment";
import { CATALOG_BY_ID } from "../catalog";
import type { ViewState } from "./view";

// VN-UI-002: the view store mirrored to the URL fragment. On start the fragment (a shared link, VN-WEB-002) sets the
// view; then the fragment follows the view, written with replaceState (no history entry per change) at most every
// `everyMs`. A fragment changed by hand or a link pasted into the same tab is applied as well. The camera lives in
// the scene's rig, so the scene registers a reader for it. The fragment never leaves the browser.

export type UrlWindow = {
  location: { hash: string };
  history: { replaceState(data: unknown, unused: string, url: string): void };
  addEventListener(name: "hashchange", f: () => void): void;
  removeEventListener(name: "hashchange", f: () => void): void;
};

let cameraSource: (() => FragmentCamera | null) | null = null;

/** The scene's camera, as target, distance and angles (null before the scene is up). */
export function setCameraSource(f: (() => FragmentCamera | null) | null): void {
  cameraSource = f;
}

const known = (id: number) => CATALOG_BY_ID.has(id);

export function currentFragment(store: StoreApi<ViewState>): string {
  const s = store.getState();
  return encodeFragment({
    t: s.t,
    rate: s.rate,
    paused: s.paused,
    selection: s.selection,
    cam: cameraSource?.() ?? null,
    layers: s.layers,
    scale: s.scale,
    lightFrom: s.lightFrom,
    pathFrame: s.pathFrame,
  });
}

/** VN-WEB-008: the view's fragment and the open challenge, so a reload keeps the question. Share leaves it out. */
export function addressFragment(store: StoreApi<ViewState>): string {
  const c = store.getState().challenge;
  return currentFragment(store) + (c ? `&${encodeChallenge(c)}` : "");
}

/** Applies the fields of a fragment that pass its checks. */
export function applyFragment(hash: string, store: StoreApi<ViewState>): void {
  const f = decodeFragment(hash, known);
  const patch: Partial<ViewState> = { challenge: decodeChallenge(hash, known) };
  if (f.t !== undefined) patch.t = f.t;
  if (f.rate !== undefined) patch.rate = f.rate;
  if (f.paused !== undefined) patch.paused = f.paused;
  if (f.selection !== undefined) patch.selection = f.selection;
  if (f.layers) patch.layers = f.layers;
  if (f.scale) patch.scale = f.scale;
  if (f.lightFrom !== undefined) patch.lightFrom = f.lightFrom;
  if (f.pathFrame) patch.pathFrame = f.pathFrame;
  store.setState(patch);
  if (f.cam) store.getState().setCamera(f.cam);
}

/** Applies the page's fragment, then keeps it in step with the view. Returns a stop function. */
export function startUrlSync(store: StoreApi<ViewState>, win: UrlWindow, everyMs = 1000): () => void {
  const read = () => win.location.hash.replace(/^#/, "");
  let last = read();
  let written = last;
  if (last) applyFragment(last, store);
  /** Applies a fragment the page did not write itself; false when there is none. */
  const changed = () => {
    const h = read();
    if (h === last) return false;
    last = written = h;
    applyFragment(h, store);
    return true;
  };
  const write = () => {
    // D-062: the browser changes the fragment before it tells the page, so on a busy page this timer can come first;
    // writing then would replace the link just opened with the old view. The next turn writes the new view.
    if (changed()) return;
    const s = addressFragment(store);
    if (s === written) return;
    written = s;
    win.history.replaceState(null, "", `#${s}`);
    last = read(); // as the browser spells it
  };
  const timer = setInterval(write, everyMs);
  win.addEventListener("hashchange", changed);
  return () => {
    clearInterval(timer);
    win.removeEventListener("hashchange", changed);
  };
}

/** The scene's camera now, or null before the scene is up (VN-SCL-006: the tour puts it back when skipped). */
export function currentCamera(): FragmentCamera | null {
  return cameraSource?.() ?? null;
}
