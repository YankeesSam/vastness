import { describe, expect, it } from "vitest";
import { parseUtc } from "../../core/time/scales";
import { buildSpaceWeather } from "../../core/spaceweather/model";
import type { DonkiFile, SolarWindFile } from "../../core/spaceweather/types";
import { beatsBetween, offRatio, pitchHz, RESONANCES, speedUp } from "./resonance";
import { createSound, type AudioLike } from "./sound";
import { windTone } from "./wind";

const by = (key: string) => RESONANCES.find((r) => r.key === key)!;

describe("resonance rhythms", () => {
  it("VN-UI-010: Io, Europa and Ganymede beat 4, 2 and 1 times a cycle, evenly (1:2:4)", () => {
    const r = by("galilean");
    expect(r.voices.map((v) => v.name)).toEqual(["Io", "Europa", "Ganymede"]);
    const beats = beatsBetween(r, 8, 0, 8);
    const at = (voice: number) => beats.filter((b) => b.voice === voice).map((b) => b.at);
    expect(at(0)).toEqual([0, 2, 4, 6]);
    expect(at(1)).toEqual([0, 4]);
    expect(at(2)).toEqual([0]);
  });

  it("VN-UI-010: Neptune and Pluto 3:2; TRAPPIST-1 b to h 24:15:9:6:4:3:2 (Luger et al. 2017)", () => {
    const counts = (key: string) => {
      const beats = beatsBetween(by(key), 10, 0, 10);
      return by(key).voices.map((_, i) => beats.filter((b) => b.voice === i).length);
    };
    expect(counts("neptune")).toEqual([3, 2]);
    expect(counts("trappist")).toEqual([24, 15, 9, 6, 4, 3, 2]);
  });

  it("VN-UI-010: the measured periods are within 5 % of every ratio, so no ratio is made up", () => {
    for (const r of RESONANCES) {
      expect(r.voices.every((v) => v.periodDays > 0)).toBe(true);
      expect(offRatio(r)).toBeLessThan(0.05);
    }
  });

  it("VN-UI-010: windows that touch neither drop nor repeat a beat", () => {
    const r = by("trappist");
    const whole = beatsBetween(r, 7, 0, 70);
    const parts = [];
    for (let i = 0; i < 700; i++) parts.push(...beatsBetween(r, 7, i / 10, (i + 1) / 10));
    expect(parts).toHaveLength(whole.length);
    expect(whole).toHaveLength(10 * (24 + 15 + 9 + 6 + 4 + 3 + 2));
    for (let i = 1; i < whole.length; i++) expect(whole[i]!.at).toBeGreaterThanOrEqual(whole[i - 1]!.at);
  });

  it("VN-UI-010: pitch follows the rate of the orbit, and the speed-up follows the chosen cycle length", () => {
    const r = by("galilean");
    expect(pitchHz(r, 1) / pitchHz(r, 2)).toBe(2);
    expect(pitchHz(r, 0) / pitchHz(r, 2)).toBe(4);
    // one Ganymede orbit (7.15 days) in 8 s
    expect(speedUp(r, 8)).toBeCloseTo((7.154553 * 86400) / 8, 6);
    expect(speedUp(r, 4)).toBeCloseTo(2 * speedUp(r, 8), 6);
  });
});

const donki = {
  credit: "",
  retrieved: "",
  rules: { analysis: "", enlil: "" },
  flareNote: null,
  cmes: [],
  flares: [],
  storms: [],
  shocks: [],
} as unknown as DonkiFile;
const hour = (t: string, speed: number | null, density: number | null) => ({
  t,
  speed,
  density,
  bz: 0,
  bt: 5,
  minutes: 60,
  source: "ACE",
});
const swpc = {
  source: "",
  credit: "",
  retrieved: "",
  span: { start: "2026-11-27T01:00Z", end: "2026-11-27T04:00Z" },
  kpSpan: { start: null, end: null },
  hours: [
    hour("2026-11-27T01:00Z", 300, 2),
    hour("2026-11-27T02:00Z", 600, 20),
    hour("2026-11-27T03:00Z", null, 3),
    hour("2026-11-27T04:00Z", 500, null),
  ],
  kp: [],
} as SolarWindFile;
const sw = buildSpaceWeather(donki, null, swpc);
const at = (iso: string) => parseUtc(iso);

describe("solar wind tone", () => {
  it("VN-UI-010: the tone is the measured hour: 1 Hz per km/s, louder when denser", () => {
    const slow = windTone(sw, at("2026-11-27T01:30:00Z"))!;
    const fast = windTone(sw, at("2026-11-27T02:30:00Z"))!;
    expect(slow.hz).toBe(300);
    expect(fast.hz).toBe(600);
    expect(fast.level).toBeGreaterThan(slow.level);
    expect(fast.level).toBeLessThanOrEqual(1);
  });

  it("VN-UI-010: no measurement, no tone: outside the span, or an hour without a speed", () => {
    expect(windTone(sw, at("2026-11-26T12:00:00Z"))).toBeNull();
    expect(windTone(sw, at("2026-11-27T03:30:00Z"))).toBeNull();
    expect(windTone(null, at("2026-11-27T01:30:00Z"))).toBeNull();
    // a speed without a density still sounds, at a middle loudness
    expect(windTone(sw, at("2026-11-27T04:30:00Z"))).toMatchObject({ hz: 500, level: 0.5 });
  });
});

/** Records what is asked of the audio output. */
function fakeAudio() {
  const log = { opened: 0, closed: 0, beats: [] as { hz: number; at: number }[], tones: [] as (number | null)[] };
  const clock = { now: 0 };
  const open = (): AudioLike => {
    log.opened++;
    return {
      now: () => clock.now,
      beat: (hz, when) => void log.beats.push({ hz, at: when }),
      tone: (x) => void log.tones.push(x?.hz ?? null),
      close: () => void log.closed++,
    };
  };
  return { log, clock, open };
}

describe("sound", () => {
  it("VN-UI-010: silent until asked: no audio output is opened before play", () => {
    const { log, open } = fakeAudio();
    const s = createSound({ open, wind: () => null });
    s.pump();
    expect(s.store.getState().playing).toBeNull();
    expect(log.opened).toBe(0);
  });

  it("VN-UI-010: play schedules the rhythm ahead of the clock, each beat once; stop closes the output", () => {
    const { log, clock, open } = fakeAudio();
    const s = createSound({ open, wind: () => null });
    s.setCycle(8);
    s.play("galilean");
    for (; clock.now < 16; clock.now += 0.25) s.pump();
    const start = log.beats[0]!.at;
    const io = log.beats.filter((b) => b.hz === pitchHz(by("galilean"), 0)).map((b) => b.at - start);
    expect(io.slice(0, 8).map((x) => Math.round(x * 1e6) / 1e6)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
    s.stop();
    expect(log.closed).toBe(1);
    const n = log.beats.length;
    s.pump();
    expect(log.beats).toHaveLength(n);
    expect(s.store.getState().playing).toBeNull();
  });

  it("VN-UI-010: after a stall the rhythm goes on from now, without a burst of missed beats", () => {
    const { log, clock, open } = fakeAudio();
    const s = createSound({ open, wind: () => null });
    s.play("trappist");
    clock.now = 100;
    const before = log.beats.length;
    s.pump();
    for (const b of log.beats.slice(before)) expect(b.at).toBeGreaterThanOrEqual(100);
    s.stop();
  });

  it("VN-UI-010: changing what plays replaces it; the wind follows the time shown", () => {
    const { log, open } = fakeAudio();
    let t = at("2026-11-27T01:30:00Z");
    const s = createSound({ open, wind: () => windTone(sw, t) });
    s.play("neptune");
    s.play("wind");
    expect([log.opened, log.closed]).toEqual([2, 1]);
    t = at("2026-11-27T02:30:00Z");
    s.pump();
    t = at("2026-11-28T12:00:00Z");
    s.pump();
    expect(log.tones).toEqual([300, 600, null]);
    s.stop();
  });
});
