import type { StoreApi } from "zustand/vanilla";
import { BODIES } from "../core/constants";
import { CATALOG_BY_ID } from "./catalog";
import { isMoon } from "../core/moons";
import { parseUtc } from "../core/time/scales";
import type { Layer, ViewState } from "./store/view";
import type { Observer } from "../core/sky/localsky";
import { GROUND_BODIES } from "./sky/PlacePicker";

// F5 (docs/TESTBED.md), VN-SCN-004, VN-CAM-004: URL parameters that fix a reference view for screenshots:
//   t=2026-01-01T00:00:00Z     simulation time (UTC)
//   cam=399,1.2e6,30,25        camera target (Horizons ID), distance km, azimuth and elevation in degrees
//   still=1                    time paused, so two frames are the same
//   layers=bodies,orbits       only these layers on
//   scale=exaggerated          exaggerated scale, placed at once (VN-SCL-002)
//   stats                      the frame-time and renderer overlay (VN-PRF-001); not a test-only switch
//   ground=40.71,-74.01[,399]  the ground view open at that latitude and east longitude on that body (VN-SCN-016,
//                              VN-SCN-025; default Earth); never written into a share link
//   embed=1                    the minimal interface for an iframe on another site (VN-WEB-007); not a test-only switch
//   ambient=1                  starts in ambient mode (VN-UI-011); not a test-only switch
// Anything that does not parse is ignored; with no parameters the app starts as usual.

export interface TestCamera {
  target: number;
  distanceKm: number;
  /** rad */
  azimuth: number;
  /** rad */
  elevation: number;
}

export interface TestParams {
  t?: number;
  cam?: TestCamera;
  still?: boolean;
  layers?: Record<Layer, boolean>;
  scale?: "exaggerated";
  stats?: boolean;
  ground?: Observer;
  embed?: boolean;
  ambient?: boolean;
}

// every layer, checked against the Layer type so a new one cannot be left out (T-200)
const LAYER_SET: Record<Layer, true> = {
  bodies: true,
  textures: true,
  labels: true,
  markers: true,
  orbits: true,
  trails: true,
  callouts: true,
  stars: true,
  spaceweather: true,
  comets: true,
  dwarfs: true,
  asteroids: true,
  moons: true,
  names: true,
  topography: true,
  smallbodies: true,
  dsn: true,
  hazard: true,
  heliosphere: true,
  exoplanets: true,
  milkyway: true,
  gravity: true,
  lighttime: true,
  lightsphere: true,
  constellations: true,
  transitzone: true,
  meteors: true,
  habitable: true,
  wobble: true,
  uncertainty: true,
  beyond: true,
  currentsheet: true,
  dust: true,
  ism: true,
};
const LAYERS = Object.keys(LAYER_SET) as readonly Layer[];
const DEG = Math.PI / 180;

export function parseTestParams(search: string): TestParams {
  const q = new URLSearchParams(search);
  const out: TestParams = {};
  const t = q.get("t");
  if (t) {
    try {
      const v = parseUtc(t);
      if (Number.isFinite(v)) out.t = v;
    } catch {
      // ignored
    }
  }
  const cam = q.get("cam")?.split(",").map(Number);
  if (
    cam &&
    cam.length === 4 &&
    cam.every(Number.isFinite) &&
    (cam[0]! in BODIES || isMoon(cam[0]!) || CATALOG_BY_ID.has(cam[0]!)) &&
    cam[1]! > 0
  ) {
    out.cam = { target: cam[0]!, distanceKm: cam[1]!, azimuth: cam[2]! * DEG, elevation: cam[3]! * DEG };
  }
  if (q.get("still") === "1") out.still = true;
  const layers = q.get("layers")?.split(",");
  if (layers && layers.some((l) => (LAYERS as readonly string[]).includes(l))) {
    out.layers = {
      bodies: false,
      textures: false,
      labels: false,
      markers: false,
      orbits: false,
      trails: false,
      callouts: false,
      stars: false,
      spaceweather: false,
      comets: false,
      dwarfs: false,
      asteroids: false,
      moons: false,
      names: false,
      topography: false,
      smallbodies: false,
      dsn: false,
      hazard: false,
      heliosphere: false,
      exoplanets: false,
      milkyway: false,
      gravity: false,
      lighttime: false,
      lightsphere: false,
      constellations: false,
      transitzone: false,
      meteors: false,
      habitable: false,
      wobble: false,
      uncertainty: false,
      beyond: false,
      currentsheet: false,
      dust: false,
      ism: false,
    };
    for (const l of layers) if ((LAYERS as readonly string[]).includes(l)) out.layers[l as Layer] = true;
  }
  if (q.get("scale") === "exaggerated") out.scale = "exaggerated";
  if (q.has("stats") && q.get("stats") !== "0") out.stats = true;
  if (q.get("embed") === "1") out.embed = true;
  if (q.get("ambient") === "1") out.ambient = true;
  const g = q.get("ground")?.split(",").map(Number);
  if (
    g &&
    (g.length === 2 || g.length === 3) &&
    g.every(Number.isFinite) &&
    Math.abs(g[0]!) <= 90 &&
    Math.abs(g[1]!) <= 180 &&
    GROUND_BODIES.includes(g[2] ?? 399)
  )
    out.ground = { body: g[2] ?? 399, lat: g[0]!, lon: g[1]! };
  return out;
}

/** Sets the store's time, pause, target (without a fly-to) and layers from the parameters. */
export function applyTestParams(p: TestParams, store: StoreApi<ViewState>): void {
  const patch: Partial<ViewState> = {};
  if (p.t !== undefined) patch.t = p.t;
  if (p.still) patch.paused = true;
  if (p.cam) {
    patch.target = p.cam.target;
    patch.cameraRequest = null; // the scene starts at this camera (SceneView), not a fragment's
  }
  if (p.layers) patch.layers = p.layers;
  if (p.scale) patch.scale = p.scale;
  store.setState(patch);
}

/** The parameters of this page load. */
export const testParams: TestParams = typeof location === "undefined" ? {} : parseTestParams(location.search);
