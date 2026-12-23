import { useEffect, useState } from "react";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import {
  encounterYear,
  ESCAPE_SPAN_YEARS,
  ESCAPING_PROBES,
  probeAsymptote,
  reachAu,
  type Asymptote,
} from "../../core/escape";
import { FLYBYS, flybyWhen } from "../../core/flybys";
import { LY_AU } from "../../core/heliosphere";
import { LY_PC, NEIGHBOURS } from "../../core/neighbours";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { SGL_AU, sglArrival, yearOf } from "../../core/sgl";
import { loadEphemeris } from "../assets/loader";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-284 (VN-SCN-028), T-285 (VN-SCN-029), T-291 (VN-SCL-009): the tab of the layer beyond the solar system: each
// escaping probe's published star encounters, the two stars that pass through the Oort cloud, and the solar
// gravitational lens with the year each probe would reach it. Each part has a button to a view that holds it.

const N = new Intl.NumberFormat("en-US");
const AU = Math.round(SGL_AU);
/** The stars offered: companions share their primary's direction. */
const LENS_STARS = NEIGHBOURS.filter((s) => s.primary === undefined);

interface Row {
  a: Asymptote | null;
  /** Year at 548 AU, or null. */
  year: number | null;
}

/** Whole-Sun views: camera distances (km) that hold the lens, the probes' lines and the stars' lines. */
function view(distanceKm: number): void {
  viewStore.getState().setCamera({ target: 10, distanceKm, azimuth: 0.6, elevation: 0.5 });
}

function useRows(ephemeris?: Promise<Ephemeris>): Row[] | "loading" | "failed" {
  const [rows, setRows] = useState<Row[] | "loading" | "failed">("loading");
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let live = true;
    (ephemeris ?? loadEphemeris())
      .then(async (eph) => {
        const lines = await Promise.all(ESCAPING_PROBES.map((p) => probeAsymptote(eph, p.id)));
        if (!live) return;
        const s = new Float64Array(6);
        const update = () => {
          const t = viewStore.getState().t;
          const next = ESCAPING_PROBES.map((p, i): Row => {
            const a = lines[i]!;
            // its speed at the time shown; without one (not launched, among the planets, past the data) its last stored
            let at = eph.state(p.id, t, s) === "ok" ? sglArrival(t, s) : null;
            if (at === null && a) at = sglArrival(a.t, [...a.from, ...a.dir.map((x) => x * a.speed)]);
            return { a, year: at === null ? null : yearOf(at) };
          });
          setRows((prev) =>
            Array.isArray(prev) && prev.every((r, i) => r.year === next[i]!.year && r.a === next[i]!.a) ? prev : next,
          );
        };
        update();
        timer = setInterval(update, READOUT_INTERVAL_MS);
      })
      .catch(() => live && setRows("failed"));
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [ephemeris]);
  return rows;
}

export function BeyondPanel({ ephemeris }: { ephemeris?: Promise<Ephemeris> }) {
  const rows = useRows(ephemeris);
  const lensStar = useView((s) => s.lensStar);
  const wait = rows === "loading" ? "Loading the probes' paths…" : "The probes' paths could not be loaded.";
  return (
    <div>
      <section className={styles.mission} aria-labelledby="escape-heading">
        <h4 id="escape-heading" className={styles.section}>
          Escaping probes
        </h4>
        <p className={styles.summary}>
          Five probes are leaving the Sun for good. Their lines run {N.format(ESCAPE_SPAN_YEARS)} years ahead, from
          their last stored positions; none comes close to a star.{" "}
          <button type="button" onClick={() => view(1.5e14)}>
            Show the probes' paths
          </button>
        </p>
        {Array.isArray(rows) ? (
          <dl className={styles.readouts} aria-label="Escaping probes">
            {ESCAPING_PROBES.map((p, i) => {
              const a = rows[i]!.a;
              return (
                <div key={p.id} data-escape={p.id}>
                  <dt>{p.name}</dt>
                  <dd>
                    {a &&
                      `${a.speed.toFixed(1)} km/s, ${(reachAu(a.speed, ESCAPE_SPAN_YEARS) / LY_AU).toFixed(1)} light-years in ${N.format(ESCAPE_SPAN_YEARS)} years`}
                    {p.encounters.map((e) => (
                      <small key={e.star} className={styles.note}>
                        {e.star}: {(e.pc * LY_PC).toFixed(1)} light-years away, about the year {encounterYear(e)}
                      </small>
                    ))}
                    {p.encounters.length === 0 && (
                      <small className={styles.note}>The study below leaves it out: it may still change course.</small>
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        ) : (
          <p className={styles.note}>{wait}</p>
        )}
        <p className={styles.note}>
          Encounters: Bailer-Jones and Farnocchia 2019, from Gaia's star motions. The stars move too, so each is far
          from where it is drawn now by the time a probe passes it.
        </p>
      </section>
      <section className={styles.mission} aria-labelledby="flybys-heading">
        <h4 id="flybys-heading" className={styles.section}>
          Stars passing through the Oort cloud
        </h4>
        <dl className={styles.readouts} aria-label="Stellar flybys">
          {FLYBYS.map((f) => (
            <div key={f.id} data-flyby={f.id}>
              <dt>{f.name}</dt>
              <dd>
                {N.format(f.published.au)} AU from the Sun, {flybyWhen(f.published.years)}
                <small className={styles.note}>{f.published.source}</small>
              </dd>
            </div>
          ))}
        </dl>
        <p className={styles.summary}>
          <button type="button" onClick={() => view(1.2e14)}>
            Show the stars' paths
          </button>
        </p>
        <p className={styles.note}>
          Drawn as straight lines from today's measured motions. The Galaxy's gravity bends the real paths: Gliese 710's
          line passes at about 11,000 AU.
        </p>
      </section>
      <section className={styles.mission} aria-labelledby="lens-heading">
        <h4 id="lens-heading" className={styles.section}>
          The Sun as a telescope
        </h4>
        <p className={styles.summary}>
          The Sun's gravity bends light passing its edge to a focus {AU} AU out and beyond, on the side away from the
          star it comes from. A telescope there would see that star's planets hugely magnified.{" "}
          <button type="button" onClick={() => view(3e11)}>
            Show the focal line
          </button>
        </p>
        <label className={styles.units}>
          Look at{" "}
          <select
            aria-label="Star the lens looks at"
            value={lensStar}
            onChange={(e) => viewStore.getState().setLensStar(Number(e.target.value))}
          >
            {LENS_STARS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {Array.isArray(rows) ? (
          <dl className={styles.readouts} aria-label={`Year each probe reaches ${AU} AU`}>
            {ESCAPING_PROBES.map((p, i) => (
              <div key={p.id} data-sgl={p.id}>
                <dt>{p.name}</dt>
                <dd>{rows[i]!.year === null ? "not known" : `${AU} AU about ${rows[i]!.year}`}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className={styles.note}>{wait}</p>
        )}
        <p className={styles.note}>At each probe's speed at the time shown.</p>
      </section>
    </div>
  );
}
