import { useEffect, useMemo, useState } from "react";
import type { CatalogObject } from "../../core/catalog/schema";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { formatDuration, measure, travelTimes, type Measure as Measured } from "../../core/measure";
import { formatDistance, formatLightTime, READOUT_INTERVAL_MS, type DistanceUnit } from "../../core/readouts";
import { CATALOG } from "../catalog";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-212 (VN-INF-009): distance and light-time from the selected object to any other object with a position, at
// the time shown; Earth by default (the Sun when Earth is selected). T-213 (VN-INF-010): how long that distance
// takes to cross on foot, by car, by airliner, at Voyager 1's and Parker Solar Probe's speeds, and at light speed.

const EARTH = 399;
const SUN = 10;

/** The object list's groups, in order; stars outside the solar system are left out. */
const GROUPS: readonly { title: string; types: readonly string[] }[] = [
  { title: "Sun and planets", types: ["star", "planet"] },
  { title: "Moons", types: ["moon"] },
  { title: "Dwarf planets, asteroids and comets", types: ["dwarf", "asteroid", "comet"] },
  { title: "Spacecraft", types: ["spacecraft"] },
  { title: "Earth satellites", types: ["satellite"] },
  { title: "Landing sites", types: ["landing"] },
];

function groups(eph: Ephemeris, selection: number): { title: string; objects: CatalogObject[] }[] {
  return GROUPS.map((g) => ({
    title: g.title,
    objects: CATALOG.objects.filter((o) => g.types.includes(o.type) && o.id !== selection && eph.has(o.id)),
  })).filter((g) => g.objects.length > 0);
}

const nameOf = (id: number): string => CATALOG.objects.find((o) => o.id === id)?.name ?? `${id}`;

export interface MeasureProps {
  selection: number;
  eph: Ephemeris;
  units: DistanceUnit;
}

export function Measure({ selection, eph, units }: MeasureProps) {
  const [target, setTarget] = useState<number>(selection === EARTH ? SUN : EARTH);
  const [m, setM] = useState<Measured | null>(null);
  const options = useMemo(() => groups(eph, selection), [eph, selection]);

  useEffect(() => {
    const a = new Float64Array(6);
    const b = new Float64Array(6);
    const update = () => {
      const t = viewStore.getState().t;
      const ok = eph.state(selection, t, a) === "ok" && eph.state(target, t, b) === "ok";
      setM((prev) => {
        if (!ok) return null;
        const next = measure(a, b);
        return prev && prev.km === next.km ? prev : next;
      });
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection, target]);

  const from = nameOf(selection);
  const to = nameOf(target);
  return (
    <section className={styles.mission} aria-labelledby="measure-heading" data-measure={target}>
      <h4 id="measure-heading" className={styles.section}>
        Measure
      </h4>
      <label className={styles.units}>
        <span className={styles.pick}>Measure to</span>
        <select aria-label="Measure to" value={target} onChange={(e) => setTarget(Number(e.target.value))}>
          {options.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {m ? (
        <>
          <dl className={styles.readouts} aria-label="Measured">
            <dt>
              {from} to {to}
            </dt>
            <dd>{formatDistance(m.km, units)}</dd>
            <dt>Light-time</dt>
            <dd>{formatLightTime(m.lightTimeS)}</dd>
          </dl>
          <h5 id="travel-heading" className={styles.section}>
            Travel time
          </h5>
          <ul className={styles.list} aria-labelledby="travel-heading">
            {travelTimes(m.km).map((x) => (
              <li key={x.name} title={x.note}>
                {x.name}: {formatDuration(x.seconds)}
              </li>
            ))}
          </ul>
          <small className={styles.note}>
            In a straight line at constant speed over the distance at the time shown (on foot 5 km/h, car 100 km/h,
            airliner 900 km/h, Voyager 1 17 km/s, Parker Solar Probe 191.7 km/s); both objects move meanwhile.
          </small>
        </>
      ) : (
        <p data-muted>No position for {to} at this time.</p>
      )}
    </section>
  );
}
