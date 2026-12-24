import { useEffect, useRef } from "react";
import { indicator, REFERENCE_MARKS } from "../../core/scale/indicator";
import { viewReadout, type ViewReadout } from "./readout";
import styles from "./ScaleBar.module.css";

// VN-SCL-004: the logarithmic scale indicator under the view: a bar from 1 m to 10^17 km with marks for reference
// distances and a pointer at the width of the view, which is written out in km, AU and light-time. It follows the
// scene's readout once per animation frame, touching the DOM only when the text changes.

/** Voyager 1's mark follows the fixed ones. */
const VOYAGER = REFERENCE_MARKS.length;

/**
 * Below the bar Earth–Sun, Voyager 1 and Sun–Proxima are close on a bar of 20 decades: Earth–Sun's name ends at its
 * mark, the other two start at theirs.
 */
const ANCHOR: Readonly<Record<string, string | undefined>> = {
  "Earth–Sun": styles.endAt,
  "Sun–Proxima": styles.startAt,
};

const pct = (p: number) => `${(100 * p).toFixed(2)}%`;

const deg = (x: number): string => `${Number(x.toPrecision(2))}°`;

/** The caption: the width of the view at the focus or, riding along, the field of view (D-044). */
function text(r: ViewReadout): string {
  if (r.rideFov) return `Field of view ${deg(r.rideFov.h)} × ${deg(r.rideFov.v)}`;
  const ind = indicator(r.widthKm, r.voyager1Km);
  return `View width ${ind.km} · ${ind.au} · ${ind.light}`;
}

export function ScaleBar({
  className,
  readout = viewReadout,
}: {
  className?: string | undefined;
  readout?: ViewReadout;
}) {
  const width = useRef<HTMLSpanElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const voyager = useRef<HTMLSpanElement>(null);
  const first = indicator(readout.widthKm, readout.voyager1Km);

  useEffect(() => {
    let raf = 0;
    let last = "";
    let lastV = "";
    const step = () => {
      const ind = indicator(readout.widthKm, readout.voyager1Km);
      const s = text(readout);
      if (s !== last && width.current && pointer.current) {
        last = s;
        width.current.textContent = s;
        pointer.current.style.left = pct(ind.position);
        pointer.current.hidden = readout.rideFov !== null;
      }
      const v = ind.marks[VOYAGER];
      const vs = v ? pct(v.position) : "";
      if (vs !== lastV && voyager.current) {
        lastV = vs;
        voyager.current.hidden = !v;
        if (v) voyager.current.style.left = vs;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [readout]);

  return (
    <figure className={`${styles.scale} ${className ?? ""}`} aria-label="Scale">
      <figcaption>
        <span ref={width}>{text(readout)}</span>
      </figcaption>
      <div className={styles.bar}>
        {/* names alternate above and below the bar so neighbours do not collide */}
        {first.marks.slice(0, VOYAGER).map((m, i) => (
          <span key={m.name} className={styles.mark} style={{ left: pct(m.position) }} title={m.name}>
            <span className={`${styles.markName} ${i % 2 ? styles.below : ""} ${ANCHOR[m.name] ?? ""}`}>{m.name}</span>
          </span>
        ))}
        <span
          ref={voyager}
          className={styles.mark}
          style={{ left: pct(first.marks[VOYAGER]?.position ?? 0) }}
          hidden={first.marks.length <= VOYAGER}
          title="Voyager 1"
        >
          {/* below, like Earth–Sun: Earth–Sun's name ends at its mark and Voyager 1's starts at its own */}
          <span className={`${styles.markName} ${styles.below} ${styles.startAt}`}>Voyager 1</span>
        </span>
        <span
          ref={pointer}
          className={styles.pointer}
          style={{ left: pct(first.position) }}
          hidden={readout.rideFov !== null}
          aria-hidden="true"
        />
      </div>
    </figure>
  );
}
