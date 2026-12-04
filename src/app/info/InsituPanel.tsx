import { useEffect, useState } from "react";
import choices from "../../../data/insitu.json";
import { binAt, binStart, plotWindow, type PlotWindow } from "../../core/insitu/insitu";
import type { InsituFile, InsituSeries } from "../../core/insitu/types";
import { formatUtc, parseUtc } from "../../core/time/scales";
import { loadInsitu } from "../assets/insitu";
import { useView } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-109 (VN-EXT-013): "Measured on board": for Voyager 1 and 2 and Parker Solar Probe (from T-115..T-117 also
// Pioneer 10 and 11, Cassini, New Horizons and Galileo), each measurement (HAPI, binned at build time) plotted around the time shown as a small single-hue line with a mark at now, the
// value at now (or under the pointer) written out, and the events in view listed. Gaps stay gaps.

/** Spacecraft with an in-situ file, and its name in public/insitu. */
export const INSITU_CRAFT = new Map<number, string>(choices.spacecraft.map((c) => [c.craft, c.file]));

const W = 240;
const H = 66;
/** Room above and below the line for the max and min labels. */
const PAD = 12;

const fmt = (v: number) => String(Number(v.toPrecision(3)));
const day = (t: number) => formatUtc(t, 0).slice(0, 10);

function binText(f: InsituFile, i: number): string {
  const t = binStart(f, i);
  if (f.stepS === 86_400) return `daily mean of ${day(t)}`;
  return `${f.stepS / 3600}-hour mean from ${formatUtc(t, 0).slice(0, 16).replace("T", " ")} UTC`;
}

function linePath(w: PlotWindow): string {
  const span = w.max - w.min || 1;
  const gaps = new Set(w.gapsBefore);
  return w.points
    .map((p, j) => {
      const x = (p.x * W).toFixed(1);
      const y = (H - PAD - ((p.y - w.min) / span) * (H - 2 * PAD)).toFixed(1);
      return `${j === 0 || gaps.has(j) ? "M" : "L"}${x},${y}`;
    })
    .join("");
}

function Series({ f, k, t }: { f: InsituFile; k: number; t: number }) {
  const s: InsituSeries = f.series[k]!;
  const [hover, setHover] = useState<number | null>(null);
  const w = plotWindow(f, k, t);
  if (w.points.length === 0) return <p className={styles.note}>{s.label}: no measurements in view.</p>;
  const shown = hover ?? binAt(f, t);
  const v = shown >= 0 ? s.values[shown] : null;
  const value =
    v !== null && v !== undefined ? `${fmt(v)} ${s.units}, ${binText(f, shown)}` : "no measurement at this time";
  const unit = (y: number) => fmt(s.log ? 10 ** y : y);
  const events = f.events
    .map((e) => ({ ...e, x: (parseUtc(e.date) - w.t0) / (w.t1 - w.t0) }))
    .filter((e) => e.x >= 0 && e.x <= 1);
  return (
    <div>
      <p>
        {s.label}
        {s.log ? " (log scale)" : ""}: {value}
      </p>
      <svg
        className={styles.plot}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label={`${s.label} from ${day(w.t0)} to ${day(w.t1)}, ${unit(w.min)} to ${unit(w.max)} ${s.units}`}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = r.width > 0 ? (e.clientX - r.left) / r.width : e.clientX / W;
          let best = w.points[0]!;
          for (const p of w.points) if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
          setHover(best.i);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <rect className={styles.plotFrame} x={0.5} y={0.5} width={W - 1} height={H - 1} />
        {events.map((e) => (
          <line key={e.date} className={styles.plotEvent} x1={e.x * W} x2={e.x * W} y1={0} y2={H} />
        ))}
        <path className={styles.plotLine} d={linePath(w)} />
        <line className={styles.plotNow} x1={w.nowX * W} x2={w.nowX * W} y1={0} y2={H} />
        <text className={styles.plotAxis} x={3} y={9}>
          {unit(w.max)}
        </text>
        <text className={styles.plotAxis} x={3} y={H - 3}>
          {unit(w.min)}
        </text>
      </svg>
    </div>
  );
}

export function InsituPanel({ craft, file }: { craft: number; file?: InsituFile }) {
  const [f, setF] = useState<InsituFile | null>(file ?? null);
  useEffect(() => {
    const name = INSITU_CRAFT.get(craft);
    if (file || !name) return;
    let live = true;
    loadInsitu(name)
      .then((d) => live && setF(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [craft, file]);
  // re-render a few times per bin, not every frame
  const t = useView((s) => (f ? Math.floor(s.t / (f.stepS / 4)) * (f.stepS / 4) : 0));
  if (!f) return null;
  const n = f.series[0]?.values.length ?? 0;
  const first = binStart(f, 0);
  const last = binStart(f, n - 1);
  const inside = t >= first - f.windowDays * 86_400 && t <= last + f.stepS + f.windowDays * 86_400;
  const events = f.events.filter((e) => Math.abs(parseUtc(e.date) - t) <= f.windowDays * 86_400);
  return (
    <section className={styles.mission} aria-labelledby="insitu-heading">
      <h4 id="insitu-heading" className={styles.section}>
        Measured on board
      </h4>
      {inside ? (
        f.series.map((s, k) => <Series key={s.key} f={f} k={k} t={t} />)
      ) : (
        <p className={styles.note}>
          Measurements cover {day(first)} to {day(last)}.
        </p>
      )}
      {events.length > 0 && (
        <ul className={styles.list}>
          {events.map((e) => (
            <li key={e.date}>
              {e.date}: {e.text}
            </li>
          ))}
        </ul>
      )}
      <p className={styles.note}>
        {f.credit}, {f.dataset.includes(", ") ? "datasets" : "dataset"} {f.dataset}, fetched {f.retrieved}.
      </p>
    </section>
  );
}
