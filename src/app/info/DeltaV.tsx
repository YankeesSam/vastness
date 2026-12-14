import { deltaVRows } from "../../core/deltav";
import styles from "./InfoPanel.module.css";

// T-292 (VN-INF-025): the delta-v chart in the Sun's panel: one bar per destination from Earth's orbit, the departure
// burn and (for the planets) the burn to match the planet's orbit stacked; the values are written out, the bars only
// show proportion. Heliocentric only: Earth's and the planets' own gravity wells and gravity assists are left out.

const ROWS = deltaVRows();
const MAX = Math.max(...ROWS.map((r) => r.depart + (r.arrive ?? 0)));
const pct = (v: number): string => `${((100 * v) / MAX).toFixed(2)}%`;

export function DeltaV() {
  return (
    <section className={styles.mission} aria-labelledby="deltav-heading">
      <h4 id="deltav-heading" className={styles.section}>
        Delta-v from Earth's orbit
      </h4>
      <p className={styles.note}>
        The speed changes a spacecraft needs after leaving Earth, going around the Sun with it at 29.8 km/s: a transfer
        orbit to each planet (leaving, then matching its orbit), escaping the Sun, and falling into it. Falling in costs
        the most: all of Earth's speed around the Sun has to be cancelled. Gravity assists and the planets' own gravity
        are left out.
      </p>
      <ul className={styles.deltav} aria-label="Delta-v from Earth's orbit">
        {ROWS.map((r) => {
          const total = r.depart + (r.arrive ?? 0);
          const text =
            r.arrive === undefined
              ? `${r.depart.toFixed(1)} km/s`
              : `${r.depart.toFixed(1)} + ${r.arrive.toFixed(1)} = ${total.toFixed(1)} km/s`;
          return (
            <li key={r.id} data-deltav={r.id} title={r.note}>
              <span className={styles.deltavLabel}>{r.label}</span>
              <span className={styles.deltavBar} aria-hidden="true">
                <span className={styles.deltavDepart} style={{ width: pct(r.depart) }} />
                {r.arrive !== undefined && <span className={styles.deltavArrive} style={{ width: pct(r.arrive) }} />}
              </span>
              <span className={styles.deltavValue}>{text}</span>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>{ROWS.find((r) => r.id === "parker")!.note}</p>
    </section>
  );
}
