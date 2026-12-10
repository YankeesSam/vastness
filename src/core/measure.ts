import { C_KM_S } from "./constants.ts";

// VN-INF-009: distance and one-way light-time between any two objects' states (km). VN-INF-010: how long a distance
// takes to cross at everyday and spacecraft speeds, in a straight line at constant speed. Pure.

export interface Measure {
  km: number;
  /** One-way light-time, s. */
  lightTimeS: number;
}

/** From two states in the same frame (x, y, z km first). */
export function measure(a: ArrayLike<number>, b: ArrayLike<number>): Measure {
  const km = Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  return { km, lightTimeS: km / C_KM_S };
}

export interface TravelSpeed {
  name: string;
  /** km/s. */
  kmS: number;
  note: string;
}

/** VN-INF-010: slowest first. */
export const TRAVEL_SPEEDS: readonly TravelSpeed[] = [
  { name: "On foot", kmS: 5 / 3600, note: "5 km/h" },
  { name: "By car", kmS: 100 / 3600, note: "100 km/h" },
  { name: "By airliner", kmS: 900 / 3600, note: "900 km/h" },
  { name: "Voyager 1", kmS: 17, note: "17 km/s relative to the Sun (NASA)" },
  { name: "Parker Solar Probe", kmS: 191.7, note: "191.7 km/s, its record on 2024-12-24 (NASA)" },
  { name: "Light", kmS: C_KM_S, note: "299,792.458 km/s" },
];

export interface TravelTime extends TravelSpeed {
  seconds: number;
}

export function travelTimes(km: number): TravelTime[] {
  return TRAVEL_SPEEDS.map((s) => ({ ...s, seconds: km / s.kmS }));
}

/** Julian year, s. */
const YEAR_S = 365.25 * 86400;

/** "1.3 s", "8 min 19 s", "3 h 26 min", "9 days 5 h", "8.77 years", "3,456 years", "2.5 million years". */
export function formatDuration(seconds: number): string {
  if (seconds < 10) return seconds === 0 ? "0 s" : `${seconds.toFixed(1)} s`;
  if (seconds < 60) return `${Math.round(seconds)} s`;
  if (seconds < 3600) {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)} min ${total % 60} s`;
  }
  if (seconds < 86400) {
    const total = Math.round(seconds / 60);
    return `${Math.floor(total / 60)} h ${total % 60} min`;
  }
  if (seconds < YEAR_S) {
    const total = Math.round(seconds / 3600);
    const d = Math.floor(total / 24);
    return `${d} ${d === 1 ? "day" : "days"} ${total % 24} h`;
  }
  const years = seconds / YEAR_S;
  if (years < 100) return `${years.toPrecision(3)} ${years.toPrecision(3) === "1.00" ? "year" : "years"}`;
  if (years < 1e6) return `${Math.round(years).toLocaleString("en-US")} years`;
  if (years < 1e9) return `${(years / 1e6).toPrecision(2)} million years`;
  return `${(years / 1e9).toPrecision(2)} billion years`;
}
