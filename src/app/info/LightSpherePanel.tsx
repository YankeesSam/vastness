import { useState } from "react";
import { decimalYear, LY_KM, RADIO_FROM, sphereRadiusKm, starsReached, type Reached } from "../../core/lighttime";
import { formatUtc, parseUtc } from "../../core/time/scales";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-223 (VN-SCN-013): the light sphere tab, shown while its layer is on: the date the user's light left Earth (a
// birthday, say), and for that sphere and the radio bubble since 1936 their radius at the time shown and the named
// neighbour stars and exoplanet hosts inside, nearest first, each chosen with a click.

/** How many stars a list shows before "and N more". */
export const LIST_MAX = 30;
const LY = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });
const MIN_DATE = "1000-01-01";

const dateOf = (tdb: number): string => formatUtc(tdb, 0).slice(0, 10);

/** The store's time to a whole year, so the lists change only when a star is reached. */
const yearOf = (t: number): number => Math.floor(decimalYear(t) * 12) / 12;

function choose(id: number): void {
  viewStore.getState().select(id);
  viewStore.getState().setTarget(id);
}

function Sphere({ title, from, t }: { title: string; from: number; t: number }) {
  if (from > t)
    return (
      <section className={styles.mission}>
        <h4 className={styles.section}>{title}</h4>
        <p>That light has not left Earth yet at the time shown.</p>
      </section>
    );
  const reached: Reached[] = starsReached(t, from);
  const label = `Stars reached by ${title.toLowerCase()}`;
  return (
    <section className={styles.mission}>
      <h4 className={styles.section}>{title}</h4>
      <p data-light-radius={LY.format(sphereRadiusKm(t, from) / LY_KM)}>
        {LY.format(sphereRadiusKm(t, from) / LY_KM)} light-years out from Earth by now;{" "}
        {reached.length === 0 ? "no named star yet." : `${reached.length} named stars inside.`}
      </p>
      {reached.length > 0 && (
        <ul className={styles.list} aria-label={label}>
          {reached.slice(0, LIST_MAX).map((r) => (
            <li key={r.id}>
              <button type="button" onClick={() => choose(r.id)}>
                {r.name}
              </button>
              {`, ${LY.format(r.ly)} ly: reached in ${Math.floor(decimalYear(r.at))}`}
            </li>
          ))}
          {reached.length > LIST_MAX && <li>and {reached.length - LIST_MAX} more</li>}
        </ul>
      )}
    </section>
  );
}

export function LightSpherePanel() {
  const from = useView((s) => s.lightFrom);
  const year = useView((s) => yearOf(s.t));
  const t = viewStore.getState().t;
  const [text, setText] = useState(() => dateOf(from));
  const onChange = (v: string) => {
    setText(v);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < MIN_DATE) return;
    try {
      viewStore.getState().setLightFrom(parseUtc(`${v}T00:00:00Z`));
    } catch {
      // not a date: left as typed
    }
  };
  return (
    <div data-light-year={year}>
      <p>
        Light that leaves Earth spreads as a sphere at 299,792 km/s. Pick a date, a birthday say, to see how far its
        light has gone and which stars it has passed.
      </p>
      <label className={styles.section}>
        Light that left Earth on{" "}
        <input type="date" min={MIN_DATE} value={text} onChange={(e) => onChange(e.target.value)} />
      </label>
      <Sphere title={`Light from ${dateOf(from)}`} from={from} t={t} />
      <Sphere title="Radio bubble" from={RADIO_FROM} t={t} />
      <p className={styles.note}>
        The radio bubble dates from the first high-power television broadcast, the Berlin Olympic Games of 1936-08-01.
        Distances from SIMBAD and the NASA Exoplanet Archive.
      </p>
    </div>
  );
}
