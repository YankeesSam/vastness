import { createStore, type StoreApi } from "zustand/vanilla";
import { spaceWeatherCache } from "../assets/spaceweather";
import { viewStore } from "../store/view";
import { beatsBetween, pitchHz, RESONANCES } from "./resonance";
import { windTone, type WindTone } from "./wind";

// T-279 (VN-UI-010): what plays, and the scheduler that keeps it playing. Nothing is opened until play is called from
// a press, and what plays is never stored or put in a link, so a page is always silent at first. A timer hands the
// beats to Web Audio a little ahead of its clock, which then plays them on time however busy the page is.

/** The audio output: Web Audio in the app, a recorder in tests. */
export interface AudioLike {
  /** The output's clock, s. */
  now(): number;
  /** A short note at a time on that clock. */
  beat(hz: number, when: number): void;
  /** The held tone from now on; null silences it. */
  tone(x: { hz: number; level: number } | null): void;
  close(): void;
}

/** Cycle lengths offered, s. */
export const CYCLES_S = [2, 4, 8, 16, 32] as const;

export interface SoundState {
  /** A resonance's key, "wind", or null when silent. */
  playing: string | null;
  cycleS: number;
}

export interface Sound {
  store: StoreApi<SoundState>;
  play(what: string): void;
  stop(): void;
  setCycle(s: number): void;
  /** Hands over what is due; the timer calls it. */
  pump(): void;
}

const PUMP_MS = 100;
/** Browsers slow a hidden tab's timers to one a second, so beats are handed over further ahead than that. */
const AHEAD_S = 1.5;
const LEAD_S = 0.1;

export function createSound({ open, wind }: { open: () => AudioLike; wind: () => WindTone | null }): Sound {
  const store = createStore<SoundState>()(() => ({ playing: null, cycleS: 8 }));
  let out: AudioLike | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  /** When the rhythm began, and up to when (since then) its beats are handed over. */
  let start = 0;
  let done = 0;

  const pump = () => {
    const { playing, cycleS } = store.getState();
    if (!out || playing === null) return;
    if (playing === "wind") {
      out.tone(wind());
      return;
    }
    const r = RESONANCES.find((x) => x.key === playing)!;
    const now = out.now() - start;
    const to = now + AHEAD_S;
    // a stalled page picks the rhythm up at the present; the beats it missed are gone
    for (const b of beatsBetween(r, cycleS, Math.max(done, now), to)) out.beat(pitchHz(r, b.voice), start + b.at);
    done = Math.max(done, to);
  };
  const stop = () => {
    clearInterval(timer);
    out?.close();
    out = null;
    store.setState({ playing: null });
  };
  const play = (what: string) => {
    stop();
    out = open();
    start = out.now() + LEAD_S;
    done = 0;
    store.setState({ playing: what });
    pump();
    timer = setInterval(pump, PUMP_MS);
  };
  return {
    store,
    play,
    stop,
    pump,
    setCycle: (cycleS) => {
      store.setState({ cycleS });
      const { playing } = store.getState();
      if (playing !== null && playing !== "wind") play(playing); // from the top at the new speed
    },
  };
}

/** Web Audio: sine notes that die away, and one held sine; a master gain keeps many voices from clipping. */
export function openWebAudio(): AudioLike {
  const ctx = new AudioContext();
  void ctx.resume();
  const master = new GainNode(ctx, { gain: 0.25 });
  master.connect(ctx.destination);
  let held: { osc: OscillatorNode; gain: GainNode } | null = null;
  return {
    now: () => ctx.currentTime,
    beat: (hz, when) => {
      const osc = new OscillatorNode(ctx, { frequency: hz });
      const gain = new GainNode(ctx, { gain: 0 });
      osc.connect(gain).connect(master);
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(0.8, when + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.35);
      osc.start(when);
      osc.stop(when + 0.36);
    },
    tone: (x) => {
      if (!held) {
        if (!x) return;
        const osc = new OscillatorNode(ctx, { frequency: x.hz });
        const gain = new GainNode(ctx, { gain: 0 });
        osc.connect(gain).connect(master);
        osc.start();
        held = { osc, gain };
      }
      // glide, so an hour's step in the data is not a click
      if (x) held.osc.frequency.setTargetAtTime(x.hz, ctx.currentTime, 0.1);
      held.gain.gain.setTargetAtTime(x ? x.level : 0, ctx.currentTime, 0.1);
    },
    close: () => {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      setTimeout(() => void ctx.close(), 150);
    },
  };
}

/** The app's one sound. */
export const sound = createSound({
  open: openWebAudio,
  wind: () => windTone(spaceWeatherCache.current, viewStore.getState().t),
});
