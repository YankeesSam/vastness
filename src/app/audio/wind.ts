// T-279 (VN-UI-010): the solar wind measured at L1 at the time shown, as a tone: 1 Hz for each km/s (the wind blows at
// some 250 to 800 km/s, which is a comfortable range to hear), louder when more protons pass. Without a measured speed
// there is no tone: nothing is made up.

import { windAt, type SpaceWeather } from "../../core/spaceweather/model";
import type { SolarWindHour } from "../../core/spaceweather/types";

export interface WindTone {
  hz: number;
  /** Loudness, 0.15 to 1. */
  level: number;
  hour: SolarWindHour;
}

/** The density (per cm³) that is as loud as it gets. */
const DENSE = 20;

export function windTone(sw: SpaceWeather | null, t: number): WindTone | null {
  const hour = sw && windAt(sw, t);
  if (!hour || hour.speed === null) return null;
  const level = hour.density === null ? 0.5 : Math.min(1, Math.max(0.15, Math.sqrt(hour.density / DENSE)));
  return { hz: hour.speed, level, hour };
}
