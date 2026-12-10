import { useEffect, useMemo, useState } from "react";
import { BELT, gapDepth, histogram, RESONANCES, semiMajorAxes } from "../../core/smallbodies/kirkwood";
import { loadAsset } from "../assets/loader";
import chart from "../charts/Chart.module.css";
import styles from "./InfoPanel.module.css";

// T-231 (VN-INF-020, W-074): the asteroid belt's structure, in the inspector while the small-body layer is on: how
// many of the shipped small bodies have each semi-major axis from 2.0 to 3.6 AU, with Jupiter's resonances marked
// where the Kirkwood gaps are, and why they are empty.

const W = 300;
const H = 120;
const PAD = { left: 4, right: 4, top: 14, bottom: 16 };

const x = (a: number) => PAD.left + ((a - BELT.from) / (BELT.to - BELT.from)) * (W - PAD.left - PAD.right);

/** One path of bars, for a few hundred bins. */
export function barsPath(counts: Uint32Array, top: number): string {
  const bw = (W - PAD.left - PAD.right) / counts.length;
  const sy = (H - PAD.top - PAD.bottom) / (top || 1);
  let d = "";
  counts.forEach((c, i) => {
    if (c === 0) return;
    const h = c * sy;
    d += `M${(PAD.left + i * bw).toFixed(2)} ${(H - PAD.bottom).toFixed(1)}v${(-h).toFixed(1)}h${bw.toFixed(2)}v${h.toFixed(1)}z`;
  });
  return d;
}

export interface BeltPanelProps {
  /** For tests: the semi-major axes (AU) instead of the shipped file. */
  load?: () => Promise<ArrayLike<number>>;
}

const shipped = () => loadAsset("smallbodies/mpc.bin").then(semiMajorAxes);

export function BeltPanel({ load = shipped }: BeltPanelProps) {
  const [a, setA] = useState<ArrayLike<number> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    load()
      .then((v) => live && setA(v))
      .catch((e: unknown) => {
        console.error("asteroid belt:", e);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [load]);
  const counts = useMemo(() => (a ? histogram(a) : null), [a]);

  if (failed) return <p>The small bodies could not be loaded.</p>;
  if (!counts || !a) return <p>Loading the small bodies…</p>;
  const top = Math.max(1, ...counts);
  const inBelt = counts.reduce((s, c) => s + c, 0);
  return (
    <div data-belt="ready">
      <h3 className={styles.name}>The asteroid belt and the Kirkwood gaps</h3>
      <figure className={chart.figure}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label="Asteroids by semi-major axis, 2.0 to 3.6 AU, with Jupiter's resonances"
          className={chart.chart}
        >
          <path d={barsPath(counts, top)} fill="#b8a88a" />
          <line className={chart.axis} x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} />
          {RESONANCES.map((r) => (
            <g key={`${r.p}:${r.q}`} data-resonance={`${r.p}:${r.q}`}>
              <line
                x1={x(r.a)}
                x2={x(r.a)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                stroke="var(--accent)"
                strokeDasharray="2 2"
                vectorEffect="non-scaling-stroke"
              />
              <text className={chart.tick} x={x(r.a)} y={PAD.top - 3} textAnchor="middle">
                {r.p}:{r.q}
              </text>
            </g>
          ))}
          {[2, 2.5, 3, 3.5].map((v) => (
            <text key={v} className={chart.tick} x={x(v)} y={H - 3} textAnchor="middle">
              {v.toFixed(1)}
            </text>
          ))}
        </svg>
        <figcaption className={chart.legend}>
          Semi-major axis (AU), bins of {BELT.bin} AU; {inBelt.toLocaleString("en-US")} of the{" "}
          {a.length.toLocaleString("en-US")} small bodies shown lie in this range.
        </figcaption>
      </figure>
      <ul className={chart.summary} aria-label="Kirkwood gaps">
        {RESONANCES.map((r) => {
          const depth = gapDepth(counts, r.a);
          return (
            <li key={`${r.p}:${r.q}`}>
              {r.p}:{r.q} at {r.a.toFixed(2)} AU: {r.p} orbits for every {r.q === 1 ? "one" : r.q} of Jupiter&apos;s;
              {Number.isFinite(depth)
                ? ` the emptiest bin near it holds ${Math.round(depth * 100)}% of the bins around it`
                : " at the belt's inner edge"}
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        An asteroid in a gap would go round the Sun a whole number of times for each whole number of Jupiter&apos;s
        orbits, so Jupiter would pull it at the same places again and again. Those tugs add up and stretch its orbit
        until it crosses Mars&apos; or Earth&apos;s and is scattered, so few asteroids stay there (Kirkwood, 1867). The
        Hildas beyond 3.7 AU are the opposite case: the 3:2 resonance shelters them. Orbits from the Minor Planet
        Center&apos;s MPCORB, as drawn by the small-body layer.
      </p>
    </div>
  );
}
