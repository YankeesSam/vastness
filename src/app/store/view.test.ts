import { describe, expect, it } from "vitest";
import { parseUtc } from "../../core/time/scales";
import { PLANET_COVERAGE } from "../../core/time/clock";
import { advanceTime, createViewStore, DEFAULT_SKY, MAX_FRAME_DT_S, tdbNow } from "./view";

describe("view store", () => {
  it("VN-TIM-004: simulation time is TDB seconds, set from UTC at the edge", () => {
    const t0 = parseUtc("2026-01-01T00:00:00Z");
    const store = createViewStore({ t: t0 });
    expect(store.getState().t).toBe(t0);
    expect(store.getState().paused).toBe(false);
    expect(store.getState().rate).toBe(1);
  });

  it("VN-TIM-004: the frame clock advances time by rate x real seconds", () => {
    const store = createViewStore({ t: 1000 });
    store.getState().tick(0.016);
    expect(store.getState().t).toBeCloseTo(1000.016, 9);
    store.getState().setRate(86400);
    store.getState().tick(0.2);
    expect(store.getState().t).toBeCloseTo(1000.016 + 17280, 6);
  });

  it("VN-TIM-004: pausing and resuming never jumps, even after a long hidden tab", () => {
    const store = createViewStore({ t: 5e8 });
    store.getState().tick(0.01);
    const before = store.getState().t;
    store.getState().setPaused(true);
    store.getState().tick(0.02);
    store.getState().tick(120); // the tab was hidden for two minutes
    expect(store.getState().t).toBe(before);
    store.getState().setPaused(false);
    store.getState().tick(120);
    // VN-TIM-004: one frame never moves more than the clamp, however long the gap.
    expect(store.getState().t - before).toBeCloseTo(MAX_FRAME_DT_S, 9);
  });

  it("VN-TIM-004: the step keeps float64 resolution far from J2000", () => {
    // 2200 is ~6.3e9 s from J2000; a 1 ms step must survive (float32 would lose it entirely).
    const t = 6.3e9;
    expect(advanceTime(t, 1, 0.001, false) - t).toBeCloseTo(0.001, 6);
    expect(advanceTime(t, -1, 0.001, false) - t).toBeCloseTo(-0.001, 6);
    expect(advanceTime(t, 1, -5, false)).toBe(t); // a clock that steps back is ignored
  });

  it("selection, camera target and layers", () => {
    const store = createViewStore({ t: 0 });
    const s = store.getState();
    expect(s.selection).toBeNull();
    expect(s.target).toBe(399);
    s.select(499);
    expect(store.getState().selection).toBe(499);
    s.setTarget(499);
    expect(store.getState().target).toBe(499);
    s.setTarget(499); // the same target again still counts as a request (VN-CAM-002 fly back)
    expect(store.getState().targetSeq).toBe(2);
    s.select(null);
    expect(store.getState().selection).toBeNull();
    expect(store.getState().layers).toEqual({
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
    });
    s.setLayer("orbits", false);
    expect(store.getState().layers.orbits).toBe(false);
    expect(store.getState().layers.labels).toBe(true);
    // VN-SCL-001: true scale by default
    expect(store.getState().scale).toBe("true");
    s.setScale("exaggerated");
    expect(store.getState().scale).toBe("exaggerated");
    // VN-SCL-007: a pulse starts at the current simulation time
    expect(store.getState().pulse).toBeNull();
    store.getState().setTime(500);
    s.setPulse(399);
    expect(store.getState().pulse).toEqual({ origin: 399, t0: 500 });
    s.setPulse(null);
    expect(store.getState().pulse).toBeNull();
    // VN-EXT-004: a command to a spacecraft is sent at the current simulation time
    expect(store.getState().command).toBeNull();
    s.sendCommand(-31);
    expect(store.getState().command).toEqual({ craft: -31, sent: 500 });
    s.sendCommand(null);
    expect(store.getState().command).toBeNull();
  });

  it("setTime replaces time without touching the rate", () => {
    const store = createViewStore({ t: 0 });
    store.getState().setRate(60);
    store.getState().setTime(123.5);
    expect(store.getState().t).toBe(123.5);
    expect(store.getState().rate).toBe(60);
  });

  it("VN-TIM-002: play, pause, reverse and the rate ladder", () => {
    const store = createViewStore({ t: 0 });
    const s = store.getState();
    s.togglePlay();
    expect(store.getState().paused).toBe(true);
    s.togglePlay();
    expect(store.getState().paused).toBe(false);
    s.faster();
    expect(store.getState().rate).toBe(60);
    s.reverse();
    expect(store.getState().rate).toBe(-60);
    s.faster();
    expect(store.getState().rate).toBe(-3600);
    s.slower();
    s.slower();
    s.slower();
    expect(store.getState().rate).toBe(-1);
  });

  it("VN-TIM-003: Now jumps to the current UTC time and plays at real time", () => {
    const store = createViewStore({ t: 0 });
    store.getState().setRate(-86400);
    store.getState().setPaused(true);
    const ms = Date.UTC(2026, 10, 27, 12);
    store.getState().now(ms);
    expect(store.getState().t).toBe(tdbNow(ms));
    expect(store.getState().rate).toBe(1);
    expect(store.getState().paused).toBe(false);
  });

  it("VN-TIM-001: the clock stops at the edge of the planets' coverage", () => {
    const store = createViewStore({ t: PLANET_COVERAGE.end - 10 });
    store.getState().setRate(86400);
    store.getState().tick(0.1);
    expect(store.getState().t).toBe(PLANET_COVERAGE.end);
    expect(store.getState().paused).toBe(true);
    store.getState().setTime(PLANET_COVERAGE.start - 1e6);
    expect(store.getState().t).toBe(PLANET_COVERAGE.start);
  });
});

describe("sky settings (VN-SCN-005, VN-SCN-007)", () => {
  it("VN-SCN-007: star brightness and the Sun's glow are set and clamped to their ranges", () => {
    const store = createViewStore();
    expect(store.getState().sky).toEqual(DEFAULT_SKY);
    store.getState().setSky({ stars: 0.3 });
    expect(store.getState().sky).toEqual({ ...DEFAULT_SKY, stars: 0.3 });
    store.getState().setSky({ stars: 2, glow: -1, glowSize: 10 });
    expect(store.getState().sky).toEqual({ ...DEFAULT_SKY, stars: 1, glow: 0, glowSize: 4 });
    store.getState().setSky({ glowSize: NaN });
    expect(store.getState().sky.glowSize).toBe(0.25);
  });

  it("VN-SCN-007: the Milky Way image is an optional layer, off by default, with its own brightness 0..1", () => {
    const store = createViewStore();
    expect(store.getState().layers.milkyway).toBe(false);
    expect(DEFAULT_SKY.milkyway).toBeGreaterThan(0);
    expect(DEFAULT_SKY.milkyway).toBeLessThanOrEqual(1);
    store.getState().setSky({ milkyway: 0.2 });
    expect(store.getState().sky.milkyway).toBe(0.2);
    store.getState().setSky({ milkyway: 3 });
    expect(store.getState().sky.milkyway).toBe(1);
    store.getState().setSky({ milkyway: -1 });
    expect(store.getState().sky.milkyway).toBe(0);
  });
});

describe("Sun view (T-145)", () => {
  it("VN-EXT-033: extreme ultraviolet by default, switchable to visible light", () => {
    const s = createViewStore();
    expect(s.getState().sunView).toBe("euv");
    s.getState().setSunView("visible");
    expect(s.getState().sunView).toBe("visible");
  });

  it("VN-SCN-023: the deep-time offset is clamped to 100,000 years either way and starts at 0", () => {
    const store = createViewStore();
    expect(store.getState().deepYears).toBe(0);
    store.getState().setDeepYears(2500);
    expect(store.getState().deepYears).toBe(2500);
    store.getState().setDeepYears(-1e7);
    expect(store.getState().deepYears).toBe(-100_000);
    store.getState().setDeepYears(NaN);
    expect(store.getState().deepYears).toBe(0);
  });
});
