import { useEffect, useState } from "react";
import {
  AIRS,
  BEST_VACUUM,
  emptiness,
  formatCount,
  INTERSTELLAR,
  SEA_LEVEL_AIR,
  TYPICAL_WIND,
  type Emptiness,
  type Medium,
} from "../../core/density";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { windAt } from "../../core/spaceweather/model";
import { spaceWeatherCache } from "../assets/spaceweather";
import { viewStore } from "../store/view";
import { cameraPlace, type CameraPlace } from "./readout";
import styles from "./ScaleBar.module.css";

// T-293 (VN-INF-026): the emptiness meter over the scale bar: atoms or molecules per cm^3 around the camera; opened, how
// that compares with air at sea level and the best laboratory vacuum. The wind is the hour measured at L1 when the
// space weather data is loaded (its layer) and covers the time, else a usual value, and the text says which.

const EARTH = AIRS.find((a) => a.id === 399)!;

interface Shown extends Emptiness {
  text: string;
  airName: string | null;
  measured: boolean;
}

function read(place: CameraPlace): Shown | null {
  if (!place.ok) return null;
  const sw = spaceWeatherCache.current;
  const windL1 = sw ? (windAt(sw, viewStore.getState().t)?.density ?? null) : null;
  const air = AIRS.find((a) => a.id === place.airId) ?? null;
  const e = emptiness({ sun: place.sun, air, heightKm: place.heightKm, windL1 });
  return { ...e, text: formatCount(e.perCm3), airName: air?.name ?? null, measured: windL1 !== null };
}

const wind = (s: Shown): string =>
  s.measured
    ? "scaled from the density measured near Earth at the time shown"
    : `scaled from a usual ${TYPICAL_WIND} per cm³ near Earth`;

const WHAT: Record<Medium, (s: Shown) => string> = {
  air: (s) =>
    `${s.airName}'s atmosphere, thinning evenly with height. High up, real air is hotter and thins more slowly, so there is more of it than this.`,
  corona: (s) => `The solar wind, ${wind(s)}. This close to the Sun the corona is denser than this.`,
  wind: (s) => `The solar wind, ${wind(s)}; it thins with the square of the distance from the Sun.`,
  interstellar: () => `The gas between the stars, past the heliopause: about ${INTERSTELLAR} per cm³.`,
};

/** "4.9 × 10¹⁸ times fewer than" or "20 times more than", or "about as many as". */
export function compare(n: number, reference: number): string {
  const r = n / reference;
  if (r > 0.67 && r < 1.5) return "about as many as";
  return r < 1 ? `${formatCount(1 / r)} times fewer than` : `${formatCount(r)} times more than`;
}

export function EmptinessMeter({ place = cameraPlace }: { place?: CameraPlace }) {
  const [s, setS] = useState<Shown | null>(() => read(place));
  useEffect(() => {
    const update = () => {
      const next = read(place);
      setS((prev) =>
        prev?.text === next?.text &&
        prev?.medium === next?.medium &&
        prev?.airName === next?.airName &&
        prev?.measured === next?.measured
          ? prev
          : next,
      );
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [place]);
  if (!s) return null;
  return (
    <details className={styles.emptiness} data-emptiness={s.medium}>
      <summary>
        Around the camera <span>{s.text} per cm³</span>
      </summary>
      <p>{WHAT[s.medium](s)}</p>
      <p>
        That is {compare(s.perCm3, SEA_LEVEL_AIR)} air at sea level on {EARTH.name} ({formatCount(SEA_LEVEL_AIR)}{" "}
        molecules per cm³), and {compare(s.perCm3, BEST_VACUUM)} the best laboratory vacuum (about {BEST_VACUUM}).
      </p>
    </details>
  );
}
