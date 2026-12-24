import { NO_FRAME, type PathFrame } from "../../core/pathframe";
import { useStore } from "zustand";
import { DEFAULT_LIGHT_FROM } from "../../core/lighttime";
import { DEFAULT_LENS_STAR } from "../../core/sgl";
import { createStore, type StoreApi } from "zustand/vanilla";
import { advanceTime, clampToRange, MAX_FRAME_DT_S, PLANET_COVERAGE, reverse, stepRate } from "../../core/time/clock";
import { tdbFromUtc } from "../../core/time/scales";
import type { QualityTier } from "../../core/quality";
import type { Challenge } from "../../core/share/challenge";
import type { FragmentCamera } from "../../core/share/fragment";
import type { ScaleMode } from "../../core/scale/mapping";
import type { Pulse, PulseOrigin } from "../../scene/pulse/pulse";
import type { Command } from "../../scene/signal/signal";
import { TRAIL_DEFAULT_DAYS } from "../../core/trails/sample";
import { DEEP_YEARS_MAX } from "../../core/sky/propermotion";

// VN-TIM-004: the view store. Simulation time is one float64 TDB seconds value since J2000 (ADR-0003), advanced by
// the frame clock (rate x real seconds, with one frame clamped so a hidden tab never jumps; src/core/time/clock.ts)
// and held inside the planets' coverage (VN-TIM-001), pausing at an edge. Selection, the camera
// target and the layer switches live here too. Per-frame camera state does not: it is mutable scene state.

export { advanceTime, MAX_FRAME_DT_S };

/**
 * callouts: VN-SCL-005 distance lines from the selection to the Sun and Earth. stars: VN-SCN-007 background stars.
 * spaceweather: VN-EXT-005 CME storms, flares, arrivals and the L1 solar wind (off by default).
 * comets: VN-EXT-015 comets with their tails, markers, labels and trails (off by default).
 * dwarfs: VN-SCN-008 dwarf planets, markers, labels and trails (off by default).
 * asteroids: T-185 (VN-EXT-024) the asteroids drawn as bodies (Vesta), markers, labels and trails (off by default).
 * moons: VN-SCN-008 the major moons of Mars to Pluto, near their planet (off by default).
 * names: VN-EXT-008 surface feature names on the body in view (off by default).
 * topography: VN-SCN-006 colour-coded elevation in place of the surface maps (off by default).
 * smallbodies: VN-EXT-010 the asteroid belt and other small bodies as a point cloud (off by default).
 * dsn: VN-EXT-012 the Deep Space Network complexes and, near the snapshot's time, their links (off by default).
 * hazard: VN-EXT-019 Sentry and Scout objects (Scout sampled orbits) and fireballs on Earth (off by default).
 * heliosphere: VN-EXT-025 termination shock, heliopause, bow wave and Oort cloud shells, shown when zoomed out past them (on by default).
 * exoplanets: VN-EXT-014 the star field's exoplanet hosts marked and labelled, and pickable (off by default).
 * milkyway: VN-SCN-007 the Milky Way image behind the stars (optional, off by default).
 * gravity: VN-SCN-011 Lagrange points and Hill spheres (off by default).
 * lighttime: VN-SCN-012 solar-system objects drawn where Earth sees them, light-time behind (off by default).
 * lightsphere: VN-SCN-013 the light sphere from a chosen date and the radio bubble (off by default).
 * constellations: VN-SCN-017 the IAU constellation figures, boundaries and names on the star background (off by default).
 * transitzone: VN-SCN-027 Earth's transit zone on the sky and the stars inside it (off by default).
 * meteors: VN-SCN-021 meteor shower streams along their parents' orbits where they meet Earth's, with peaks and radiants (off by default).
 * habitable: VN-SCN-022 the Sun's habitable zone and frost line as rings in the ecliptic (off by default).
 * wobble: VN-SCN-024 the Sun's path about the solar-system barycentre, 1900-2100 (off by default).
 * uncertainty: VN-SCN-026 clouds of possible orbits about the comets, Apophis and the interstellar objects (off by default).
 * beyond: VN-SCN-028, VN-SCN-029, VN-SCL-009 the escaping probes' futures, two stellar flybys and the solar gravitational lens (off by default).
 * currentsheet: VN-SCN-031 the heliospheric current sheet out to the heliopause (off by default).
 * dust: VN-SCN-032 the zodiacal dust cloud and the rings along Earth's and Venus' orbits (off by default).
 * ism: VN-SCN-030 the Local Interstellar Cloud, the Local Bubble and the young clusters about it (off by default).
 */
export type Layer =
  | "bodies"
  | "textures"
  | "labels"
  | "markers"
  | "orbits"
  | "trails"
  | "callouts"
  | "stars"
  | "spaceweather"
  | "comets"
  | "dwarfs"
  | "asteroids"
  | "moons"
  | "names"
  | "topography"
  | "smallbodies"
  | "dsn"
  | "hazard"
  | "heliosphere"
  | "exoplanets"
  | "milkyway"
  | "gravity"
  | "lighttime"
  | "lightsphere"
  | "constellations"
  | "transitzone"
  | "meteors"
  | "habitable"
  | "wobble"
  | "uncertainty"
  | "beyond"
  | "currentsheet"
  | "dust"
  | "ism";

/** VN-SCN-005, VN-SCN-007: the sky and Sun settings, each 0 (off) to 1 (full) or a size factor. */
export interface SkySettings {
  /** Star brightness, 0..1 (dimmable). */
  stars: number;
  /** Sun glow brightness, 0..2. */
  glow: number;
  /** Sun glow size factor, 0.25..4. */
  glowSize: number;
  /** Milky Way image brightness, 0..1 (dimmable; drawn when the milkyway layer is on). */
  milkyway: number;
}

export const DEFAULT_SKY: SkySettings = { stars: 0.8, glow: 1, glowSize: 1, milkyway: 0.5 };

export type SunView = "euv" | "visible";

export interface ViewState {
  /** TDB seconds since J2000. */
  t: number;
  /** Simulation seconds per real second; negative runs backwards. */
  rate: number;
  paused: boolean;
  /** Horizons ID of the selected object, or null. */
  selection: number | null;
  /** Horizons ID the camera is aimed at (and follows). */
  target: number;
  /** VN-ACC-002: the object the camera follows now (set by the scene when it arrives or releases), or null. */
  following: number | null;
  /** Bumped by every setTarget, so choosing the current target again flies back to it. */
  targetSeq: number;
  /** How far from the target the flight ends, km, where whoever asked for it said so; else null. */
  targetDistanceKm: number | null;
  /** VN-UI-011: ambient mode: the interface is hidden and the camera flies and turns slowly. */
  ambient: boolean;
  setAmbient(on: boolean): void;
  layers: Record<Layer, boolean>;
  /** VN-UI-002: a camera to jump to (a shared link), applied by the scene when cameraSeq changes. */
  cameraRequest: FragmentCamera | null;
  cameraSeq: number;
  /** VN-SCL-001, VN-SCL-002: true or exaggerated scale (the scene animates the switch, VN-SCL-003). */
  scale: ScaleMode;
  /** VN-SCL-007: the light-speed pulse, or null when off. */
  pulse: Pulse | null;
  /** VN-EXT-004: the command sent to a spacecraft (its reply follows), or null when none. */
  command: Command | null;
  /** VN-CAM-007: the camera rides on this spacecraft along this instrument's boresight, or null. */
  ride: Ride | null;
  setRide(ride: Ride | null): void;
  /** VN-CAT-004: spacecraft trail range, days back and ahead (Infinity: the whole coverage). */
  trailDays: number;
  /** VN-SCN-023: the deep-time sky's offset from the simulation time, Julian years (-100,000 .. 100,000). */
  deepYears: number;
  sky: SkySettings;
  /** VN-PRF-003: the quality tier the scene draws at. */
  quality: QualityTier;
  /** VN-EXT-033: the Sun image shown up close: extreme ultraviolet (SDO/AIA 171) or visible light (SDO/HMI). */
  sunView: SunView;
  setSunView(view: SunView): void;
  /** VN-SCN-013: the date (TDB s) the light sphere's light left Earth. */
  lightFrom: number;
  setLightFrom(t: number): void;
  /** VN-SCL-009: the star (neighbour id) the solar gravitational lens looks at. */
  lensStar: number;
  setLensStar(id: number): void;
  /** VN-SCN-014, VN-SCN-015: the body the paths are seen from, and whether they turn with it. */
  pathFrame: PathFrame;
  setPathFrame(frame: PathFrame): void;
  /** VN-WEB-008: the question the link asked, or null. */
  challenge: Challenge | null;
  setChallenge(challenge: Challenge | null): void;
  tick(dtRealS: number): void;
  setTime(t: number): void;
  setRate(rate: number): void;
  setPaused(paused: boolean): void;
  /** VN-TIM-002 */
  togglePlay(): void;
  faster(): void;
  slower(): void;
  reverse(): void;
  /** VN-TIM-003: the current UTC instant (ms since the Unix epoch, default the wall clock), playing at real time. */
  now(ms?: number): void;
  select(id: number | null): void;
  setTarget(id: number, distanceKm?: number): void;
  setFollowing(id: number | null): void;
  setLayer(layer: Layer, on: boolean): void;
  /** Places the camera at once (no fly-to) and makes its target the camera target. */
  setCamera(cam: FragmentCamera): void;
  setTrailDays(days: number): void;
  setDeepYears(years: number): void;
  setScale(scale: ScaleMode): void;
  /** VN-SCL-007: sends a pulse from the origin now (simulation time); null turns it off. */
  setPulse(origin: PulseOrigin | null): void;
  /** VN-EXT-004: sends a command from Earth to the spacecraft now (simulation time); null clears it. */
  sendCommand(craft: number | null): void;
  /** Values are clamped to their ranges. */
  setSky(patch: Partial<SkySettings>): void;
  setQuality(quality: QualityTier): void;
}

/** VN-CAM-007: ride along: a spacecraft's Horizons ID and an instrument key of its pointing (public/attitude). */
export interface Ride {
  craft: number;
  instrument: string;
}

/** TDB seconds for the current wall-clock instant (UTC to TDB at the edge, ADR-0003). */
export function tdbNow(ms = Date.now()): number {
  const d = new Date(ms);
  const seconds = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() + d.getUTCMilliseconds() / 1000;
  return tdbFromUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), seconds);
}

export interface ViewInit {
  t?: number;
  target?: number;
}

export function createViewStore(init: ViewInit = {}): StoreApi<ViewState> {
  return createStore<ViewState>()((set) => ({
    t: init.t ?? tdbNow(),
    rate: 1,
    paused: false,
    selection: null,
    target: init.target ?? 399,
    targetSeq: 0,
    targetDistanceKm: null,
    ambient: false,
    setAmbient: (ambient) => set({ ambient }),
    following: null,
    layers: {
      bodies: true,
      textures: true,
      labels: true,
      markers: true,
      orbits: true,
      trails: true,
      callouts: true,
      stars: true,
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
      heliosphere: true,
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
    },
    sky: { ...DEFAULT_SKY },
    quality: "high",
    sunView: "euv",
    setSunView: (sunView) => set({ sunView }),
    lightFrom: DEFAULT_LIGHT_FROM,
    setLightFrom: (lightFrom) => set({ lightFrom }),
    lensStar: DEFAULT_LENS_STAR,
    setLensStar: (lensStar) => set({ lensStar }),
    challenge: null,
    setChallenge: (challenge) => set({ challenge }),
    pathFrame: NO_FRAME,
    setPathFrame: (f) => set({ pathFrame: f.centre === null ? NO_FRAME : { centre: f.centre, rotating: f.rotating } }),
    trailDays: TRAIL_DEFAULT_DAYS,
    deepYears: 0,
    scale: "true",
    pulse: null,
    command: null,
    ride: null,
    setRide: (ride) => set({ ride }),
    tick: (dt) =>
      set((s) => {
        const c = clampToRange(advanceTime(s.t, s.rate, dt, s.paused), PLANET_COVERAGE.start, PLANET_COVERAGE.end);
        return c.atEdge ? { t: c.t, paused: true } : { t: c.t };
      }),
    setTime: (t) => set({ t: clampToRange(t, PLANET_COVERAGE.start, PLANET_COVERAGE.end).t }),
    setRate: (rate) => set({ rate }),
    setPaused: (paused) => set({ paused }),
    togglePlay: () => set((s) => ({ paused: !s.paused })),
    faster: () => set((s) => ({ rate: stepRate(s.rate, 1) })),
    slower: () => set((s) => ({ rate: stepRate(s.rate, -1) })),
    reverse: () => set((s) => ({ rate: reverse(s.rate) })),
    now: (ms) => set({ t: tdbNow(ms), rate: 1, paused: false }),
    select: (selection) => set({ selection }),
    setTarget: (target, distanceKm) =>
      set((s) => ({ target, targetSeq: s.targetSeq + 1, targetDistanceKm: distanceKm ?? null })),
    setFollowing: (following) => set({ following }),
    cameraRequest: null,
    cameraSeq: 0,
    setCamera: (cam) => set((s) => ({ cameraRequest: cam, cameraSeq: s.cameraSeq + 1, target: cam.target })),
    setLayer: (layer, on) => set((s) => ({ layers: { ...s.layers, [layer]: on } })),
    setScale: (scale) => set({ scale }),
    setPulse: (origin) => set((s) => ({ pulse: origin === null ? null : { origin, t0: s.t } })),
    sendCommand: (craft) => set((s) => ({ command: craft === null ? null : { craft, sent: s.t } })),
    setSky: (patch) =>
      set((s) => ({
        sky: {
          stars: clamp(patch.stars ?? s.sky.stars, 0, 1),
          glow: clamp(patch.glow ?? s.sky.glow, 0, 2),
          glowSize: clamp(patch.glowSize ?? s.sky.glowSize, 0.25, 4),
          milkyway: clamp(patch.milkyway ?? s.sky.milkyway, 0, 1),
        },
      })),
    setQuality: (quality) => set({ quality }),
    setTrailDays: (trailDays) => set({ trailDays: trailDays > 0 ? trailDays : TRAIL_DEFAULT_DAYS }),
    setDeepYears: (years) =>
      set({ deepYears: Number.isFinite(years) ? clamp(Math.round(years), -DEEP_YEARS_MAX, DEEP_YEARS_MAX) : 0 }),
  }));
}

const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

/** The app's one view store. */
export const viewStore = createViewStore();

export function useView<T>(selector: (s: ViewState) => T): T {
  return useStore(viewStore, selector);
}
