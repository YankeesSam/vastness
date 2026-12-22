// T-279 (VN-UI-010): orbital resonances as rhythm. Each world beats once per orbit, at the resonance's whole-number
// ratio, and its pitch rises with its orbital rate, so 1:2 is also an octave and 3:2 a fifth. The orbits keep these
// ratios on average only counted from their slowly turning alignments; the periods against the stars, kept here with
// their sources, are a few percent off (offRatio), and the dialog says so. All voices start together, which the real
// worlds need not do (Io, Europa and Ganymede never line up all three). Pure: no DOM, no Web Audio.

import { planetsOf } from "../../core/exoplanets";
import { NEIGHBOURS } from "../../core/neighbours";

export interface Voice {
  readonly name: string;
  /** Orbits per cycle of the resonance. */
  readonly orbits: number;
  /** Measured sidereal period, days. */
  readonly periodDays: number;
}

export interface Resonance {
  readonly key: string;
  readonly name: string;
  /** Fastest first. */
  readonly voices: readonly Voice[];
  /** Where the periods come from. */
  readonly source: string;
}

const TRAPPIST_ID = NEIGHBOURS.find((s) => s.name === "TRAPPIST-1")!.id;
/** TRAPPIST-1 b to h: Luger et al. 2017, Nature Astronomy 1, 0129. */
const TRAPPIST_ORBITS = [24, 15, 9, 6, 4, 3, 2];

export const RESONANCES: readonly Resonance[] = [
  {
    key: "galilean",
    name: "Io, Europa and Ganymede",
    voices: [
      { name: "Io", orbits: 4, periodDays: 1.769138 },
      { name: "Europa", orbits: 2, periodDays: 3.551181 },
      { name: "Ganymede", orbits: 1, periodDays: 7.154553 },
    ],
    source: "NASA NSSDCA Jovian Satellite Fact Sheet",
  },
  {
    key: "trappist",
    name: "TRAPPIST-1's seven planets",
    voices: [...planetsOf(TRAPPIST_ID)!.planets]
      .sort((a, b) => a.periodDays! - b.periodDays!)
      .map((p, i) => ({ name: p.name, orbits: TRAPPIST_ORBITS[i]!, periodDays: p.periodDays! })),
    source: "NASA Exoplanet Archive",
  },
  {
    key: "neptune",
    name: "Neptune and Pluto",
    voices: [
      { name: "Neptune", orbits: 3, periodDays: 60_189 },
      { name: "Pluto", orbits: 2, periodDays: 90_560 },
    ],
    source: "NASA NSSDCA Planetary Fact Sheets",
  },
];

export interface Beat {
  /** Index into the resonance's voices. */
  voice: number;
  /** Seconds since the rhythm began. */
  at: number;
}

/** The beats in [from, to), in time order, with a cycle lasting `cycleS` seconds. Adjacent windows share no beat. */
export function beatsBetween(r: Resonance, cycleS: number, from: number, to: number): Beat[] {
  const out: Beat[] = [];
  r.voices.forEach((v, voice) => {
    // one early, then compared by time, so rounding never puts a beat in two windows or in none
    for (let k = Math.max(0, Math.floor((from * v.orbits) / cycleS) - 1); ; k++) {
      const at = (k * cycleS) / v.orbits;
      if (at >= to) break;
      if (at >= from) out.push({ voice, at });
    }
  });
  return out.sort((a, b) => a.at - b.at || a.voice - b.voice);
}

/** The slowest world's pitch. */
const LOWEST_HZ = 165;

/** A voice's pitch: its orbital rate, moved up into hearing by one factor for the whole system. */
export function pitchHz(r: Resonance, voice: number): number {
  return (LOWEST_HZ * r.voices[voice]!.orbits) / r.voices[r.voices.length - 1]!.orbits;
}

/** How long a cycle of the resonance takes, days, by its slowest world. */
export function cycleDays(r: Resonance): number {
  const slowest = r.voices[r.voices.length - 1]!;
  return slowest.orbits * slowest.periodDays;
}

/** How many times faster than the sky the rhythm runs. */
export const speedUp = (r: Resonance, cycleS: number): number => (cycleDays(r) * 86_400) / cycleS;

/** The largest share by which a measured period misses its whole-number ratio to the slowest world. */
export function offRatio(r: Resonance): number {
  const cycle = cycleDays(r);
  return Math.max(...r.voices.map((v) => Math.abs((v.orbits * v.periodDays) / cycle - 1)));
}
