import { useEffect, useMemo, useState } from "react";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { cycleExtremes, monthlyMeans, smoothed13 } from "../../core/spaceweather/cycle";
import type { GeoStorm, SrsDay } from "../../core/spaceweather/types";
import { formatUtc } from "../../core/time/scales";
import { loadSrsRecord, SRS_CREDIT } from "../assets/srs";
import { LineChart, type Marker } from "../charts/LineChart";
import chart from "../charts/Chart.module.css";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-230 (VN-INF-019, W-073): the solar cycle in the space weather panel, on request: the SESC daily sunspot number as
// monthly means since 1996 and their 13-month smoothed mean, with the smoothed maxima and minima, the time shown and
// the geomagnetic storms of Kp 8 or more from DONKI. A click on the chart, or a date in the summary, goes there.

export const STRONG_KP = 8;

const go = (t: number) => viewStore.getState().setTime(t);
const day = (t: number): string => formatUtc(t, 0).slice(0, 10);

export interface SolarCycleChartProps {
  storms: readonly (GeoStorm & { t: number })[];
  /** For tests: the record instead of the shipped files. */
  load?: () => Promise<SrsDay[]>;
}

export function SolarCycleChart({ storms, load = loadSrsRecord }: SolarCycleChartProps) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<SrsDay[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [cursor, setCursor] = useState(() => viewStore.getState().t);

  useEffect(() => {
    if (!open) return;
    let live = true;
    load()
      .then((d) => live && setDays(d))
      .catch((e: unknown) => {
        console.error("solar cycle:", e);
        if (live) setFailed(true);
      });
    const timer = setInterval(() => setCursor(viewStore.getState().t), READOUT_INTERVAL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [open, load]);

  const cycle = useMemo(() => {
    if (!days) return null;
    const means = monthlyMeans(days);
    const smooth = smoothed13(means);
    const extremes = cycleExtremes(means, smooth);
    const t = Float64Array.from(means, (m) => m.t);
    const t0 = t[0] ?? 0;
    const t1 = t.at(-1) ?? 0;
    const strong = storms.filter((g) => g.kpMax >= STRONG_KP && g.t >= t0 && g.t <= t1);
    return { means, smooth, extremes, t, strong };
  }, [days, storms]);

  return (
    <section aria-labelledby="cycle-heading" data-cycle={cycle ? "ready" : "none"}>
      <h3 id="cycle-heading" className={styles.name}>
        Solar cycle
      </h3>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>
          Chart the solar cycle
        </button>
      ) : failed ? (
        <p>The sunspot record could not be loaded.</p>
      ) : !cycle ? (
        <p>Loading the sunspot record…</p>
      ) : (
        <>
          <LineChart
            label="Sunspot number by month since 1996"
            t={cycle.t}
            unit=""
            series={[
              { label: "Monthly mean", values: cycle.means.map((m) => m.mean), colour: "#9aa3b5" },
              { label: "13-month smoothed", values: cycle.smooth, colour: "var(--accent)", dashed: true },
            ]}
            markers={[
              ...cycle.extremes.map((e): Marker => ({
                t: e.t,
                kind: e.kind === "max" ? "peak" : "dip",
                label: `${e.kind === "max" ? "Maximum" : "Minimum"} ${e.month}`,
              })),
              ...cycle.strong.map((g): Marker => ({ t: g.t, kind: "storm", label: `Kp ${g.kpMax} storm ${day(g.t)}` })),
            ]}
            cursor={cursor}
            onPick={go}
          />
          <ul className={chart.summary} aria-label="Solar cycle summary">
            {cycle.extremes.map((e) => (
              <li key={e.month}>
                Smoothed {e.kind === "max" ? "maximum" : "minimum"}{" "}
                <button type="button" onClick={() => go(e.t)} title="Go to this time">
                  {e.month}
                </button>
                : {e.value.toFixed(1)}
              </li>
            ))}
            <li>
              Geomagnetic storms of Kp {STRONG_KP} or more (red marks, DONKI since 2010):{" "}
              {cycle.strong.length === 0
                ? "none"
                : cycle.strong.map((g, k) => (
                    <span key={g.id}>
                      {k > 0 && ", "}
                      <button type="button" onClick={() => go(g.t)} title="Go to this time">
                        {day(g.t)}
                      </button>
                    </span>
                  ))}
            </li>
          </ul>
          <p className={styles.note}>
            The SESC daily sunspot number, {cycle.means[0]!.month} to {cycle.means.at(-1)!.month}; the smoothed mean
            weighs the 13 months centred on each, the end months by half. {SRS_CREDIT}.
          </p>
        </>
      )}
    </section>
  );
}
