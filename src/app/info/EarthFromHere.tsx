import { useEffect, useState } from "react";
import { earthSeen, formatAngle, NAKED_EYE_LIMIT, type EarthSeen } from "../../core/earthview";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-214 (VN-INF-011): Earth as seen from the selected object at the time shown: its apparent size, its brightness
// (Mallama and Hilton 2018) and how far from the Sun it appears in that sky.

const SUN = 10;
const EARTH = 399;

function same(a: EarthSeen | null, b: EarthSeen | null): boolean {
  return a !== null && b !== null && a.km === b.km && a.phaseDeg === b.phaseDeg;
}

export function EarthFromHere({ selection, name, eph }: { selection: number; name: string; eph: Ephemeris }) {
  const [seen, setSeen] = useState<EarthSeen | null>(null);
  useEffect(() => {
    const obs = new Float64Array(6);
    const earth = new Float64Array(6);
    const sun = new Float64Array(6);
    const update = () => {
      const t = viewStore.getState().t;
      const ok =
        eph.state(selection, t, obs) === "ok" && eph.state(EARTH, t, earth) === "ok" && eph.state(SUN, t, sun) === "ok";
      const next = ok ? earthSeen(obs, earth, sun) : null;
      setSeen((prev) => (same(prev, next) ? prev : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection]);
  if (!seen) return null;
  return (
    <section className={styles.mission} aria-labelledby="earth-here-heading" data-earth-here={selection}>
      <h4 id="earth-here-heading" className={styles.section}>
        Earth from here
      </h4>
      <dl className={styles.readouts} aria-label={`Earth seen from ${name}`}>
        <dt>Apparent size</dt>
        <dd>{formatAngle(seen.diameterRad)} across</dd>
        <dt>Brightness</dt>
        <dd>
          magnitude {seen.magnitude.toFixed(1)},{" "}
          {seen.nakedEye ? "bright enough for the naked eye" : "too faint for the naked eye"}
          <small className={styles.note}>
            Lower is brighter; the faintest stars the eye sees in a dark sky are about magnitude {NAKED_EYE_LIMIT}.
            {seen.phaseDeg > 90 &&
              " Earth shows a crescent from here; the brightness model is least certain at such phase angles."}{" "}
            Mallama and Hilton 2018.
          </small>
        </dd>
        <dt>Angle from the Sun</dt>
        <dd>
          {seen.elongationDeg.toFixed(1)}°
          <small className={styles.note}>
            How far from the Sun Earth appears in {name}'s sky; close to the Sun it is lost in the glare.
          </small>
        </dd>
      </dl>
    </section>
  );
}
