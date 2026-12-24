import { AU_KM, C_KM_S } from "../../core/constants";
import { MILE_KM, type DistanceUnit, type Readout } from "../../core/readouts";

// T-280 (VN-ACC-005): the selected object said aloud: its name, distance and light-time, by the browser's speech
// synthesis or, where it has no voice of its own, through a live region for the screen reader. Some browsers also offer
// voices that send the text to a server: those are never used (ADR-0005: nothing leaves the browser).

const YEAR_S = 365.25 * 86_400;
const LY_KM = C_KM_S * YEAR_S;

const sig3 = (x: number): string => Number(x.toPrecision(3)).toLocaleString("en-US");

function spokenDistance(km: number, unit: DistanceUnit): string {
  if (km >= 0.1 * LY_KM) return `${sig3(km / LY_KM)} light-years`;
  if (unit === "au") return `${sig3(km / AU_KM)} astronomical units`;
  const v = unit === "mi" ? km / MILE_KM : km;
  const name = unit === "mi" ? "miles" : "kilometres";
  if (v >= 999.5e6) return `${sig3(v / 1e9)} billion ${name}`;
  if (v >= 999.5e3) return `${sig3(v / 1e6)} million ${name}`;
  return `${sig3(v)} ${name}`;
}

const count = (n: number, unit: string): string => `${n} ${unit}${n === 1 ? "" : "s"}`;

function spokenTime(s: number): string {
  if (s >= 0.1 * YEAR_S) return `${sig3(s / YEAR_S)} years`;
  if (s < 0.95) return "less than a second";
  const total = Math.round(s);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return m > 0 ? `${count(h, "hour")} ${count(m, "minute")}` : count(h, "hour");
  if (m > 0) return total % 60 > 0 ? `${count(m, "minute")} ${count(total % 60, "second")}` : count(m, "minute");
  return count(total, "second");
}

const EARTH = 399;

/** "Mars. 224 million kilometres from Earth. Light takes 12 minutes 29 seconds." Earth's is from the Sun. */
export function spokenPlace(name: string, id: number, r: Readout | null, unit: DistanceUnit): string {
  if (!r) return `${name}. No position at this time.`;
  const [km, from] = id === EARTH ? [r.sunKm, "the Sun"] : [r.earthKm, "Earth"];
  return `${name}. ${spokenDistance(km, unit)} from ${from}. Light takes ${spokenTime(km / C_KM_S)}.`;
}

export interface Speaker {
  say(text: string): Promise<void>;
  stop(): void;
}

/** Browsers list their voices a moment after they are first asked. */
const VOICES_WAIT_MS = 500;

/** An English voice on the device, the user's default first; undefined where there is none. */
export function localVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const own = voices.filter((v) => v.localService && /^en\b/i.test(v.lang));
  return own.find((v) => v.default) ?? own[0];
}

export function createSpeaker(
  synth: SpeechSynthesis | undefined,
  live: (text: string) => void,
  waitMs = VOICES_WAIT_MS,
): Speaker {
  let latest = 0;
  let waited = false;
  synth?.getVoices();
  return {
    async say(text) {
      const n = ++latest;
      if (!synth) return live(text);
      if (synth.getVoices().length === 0 && !waited) {
        await new Promise((r) => setTimeout(r, waitMs));
        waited = true;
        if (n !== latest) return; // something newer to say, or stopped
      }
      const voice = localVoice(synth.getVoices());
      if (!voice) return live(text);
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") live(text);
      };
      synth.speak(u);
    },
    stop() {
      latest++;
      synth?.cancel();
    },
  };
}
