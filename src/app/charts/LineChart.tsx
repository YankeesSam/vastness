import type { MouseEvent } from "react";
import { utcFromTdb } from "../../core/time/scales";
import styles from "./Chart.module.css";

// T-229 (VN-INF-018), also used by T-230 (VN-INF-019): a small SVG line chart over time. Times are TDB seconds since
// J2000; values NaN where missing (the line breaks there). The time shown is a vertical cursor; a click on the plot
// asks to move the time there. The figure is role="img" with its label; each user gives the numbers in text too.

export interface Series {
  label: string;
  values: ArrayLike<number>;
  /** CSS colour; the default cycles through the accent and two muted tones. */
  colour?: string;
  /** Wider and dimmer, for a smoothed mean drawn behind its data. */
  dashed?: boolean;
}

export interface Marker {
  t: number;
  label: string;
  /** "peak" marks sit at the top of the plot, "storm" at the bottom. */
  kind: "peak" | "dip" | "storm";
}

export interface LineChartProps {
  label: string;
  t: ArrayLike<number>;
  series: readonly Series[];
  /** Unit after the axis' top value ("km/s", "AU"). */
  unit: string;
  /** The time shown, drawn as a cursor when inside the span. */
  cursor?: number | undefined;
  markers?: readonly Marker[];
  onPick?: ((t: number) => void) | undefined;
}

export const W = 300;
export const H = 120;
const PAD = { left: 4, right: 4, top: 12, bottom: 16 };
const COLOURS = ["var(--accent)", "#e0a24a", "#9aa3b5"];

const yearOf = (t: number): number => utcFromTdb(t).year;

/** The SVG path for one series: x from t, y from the value scaled to [0, top]. Gaps start a new subpath. */
export function linePath(t: ArrayLike<number>, v: ArrayLike<number>, t0: number, t1: number, top: number): string {
  const sx = (W - PAD.left - PAD.right) / (t1 - t0 || 1);
  const sy = (H - PAD.top - PAD.bottom) / (top || 1);
  let d = "";
  let pen = false;
  for (let k = 0; k < v.length; k++) {
    const y = v[k]!;
    if (!Number.isFinite(y)) {
      pen = false;
      continue;
    }
    const px = PAD.left + (t[k]! - t0) * sx;
    const py = H - PAD.bottom - y * sy;
    d += `${pen ? "L" : "M"}${px.toFixed(1)} ${py.toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** The axis' top: the largest value rounded up to 1, 1.5, 2, 2.5, 3, 4, 5, 6 or 8 times a power of ten. */
export function niceTop(max: number): number {
  if (!(max > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= max) return Number((m * p).toPrecision(2)); // no 0.30000000000000004 on the axis
  return 10 * p;
}

export function LineChart({ label, t, series, unit, cursor, markers = [], onPick }: LineChartProps) {
  const n = t.length;
  const t0 = t[0] ?? 0;
  const t1 = t[n - 1] ?? 1;
  let max = 0;
  for (const s of series) for (let k = 0; k < s.values.length; k++) if (s.values[k]! > max) max = s.values[k]!;
  const top = niceTop(max);
  const x = (tt: number) => PAD.left + ((tt - t0) / (t1 - t0 || 1)) * (W - PAD.left - PAD.right);
  const pick = (e: MouseEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const f = (((e.clientX - r.left) / r.width) * W - PAD.left) / (W - PAD.left - PAD.right);
    onPick(t0 + Math.min(1, Math.max(0, f)) * (t1 - t0));
  };
  return (
    <figure className={styles.figure}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        className={onPick ? `${styles.chart} ${styles.pickable}` : styles.chart}
        onClick={pick}
        data-chart={label}
      >
        <line className={styles.axis} x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} />
        <text className={styles.tick} x={PAD.left} y={PAD.top - 2}>
          {top} {unit}
        </text>
        <text className={styles.tick} x={PAD.left} y={H - 2}>
          {yearOf(t0)}
        </text>
        <text className={styles.tick} x={W - PAD.right} y={H - 2} textAnchor="end">
          {yearOf(t1)}
        </text>
        {series.map((s, k) => (
          <path
            key={s.label}
            d={linePath(t, s.values, t0, t1, top)}
            fill="none"
            stroke={s.colour ?? COLOURS[k % COLOURS.length]}
            strokeWidth={s.dashed ? 2 : 1.2}
            strokeOpacity={s.dashed ? 0.9 : 1}
            strokeDasharray={s.dashed ? "4 2" : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {markers.map((m) => (
          <g key={`${m.kind}-${m.t}`} className={styles[m.kind]}>
            <title>{m.label}</title>
            {m.kind === "storm" ? (
              <path d={`M${x(m.t).toFixed(1)} ${H - PAD.bottom}l-2.5 -5h5z`} />
            ) : (
              <circle cx={x(m.t)} cy={m.kind === "peak" ? PAD.top : H - PAD.bottom} r={2.5} />
            )}
          </g>
        ))}
        {cursor !== undefined && cursor >= t0 && cursor <= t1 && (
          <line
            className={styles.cursor}
            data-cursor=""
            x1={x(cursor)}
            x2={x(cursor)}
            y1={PAD.top}
            y2={H - PAD.bottom}
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <figcaption className={styles.legend}>
        {series.map((s, k) => (
          <span key={s.label}>
            <i style={{ background: s.colour ?? COLOURS[k % COLOURS.length] }} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
