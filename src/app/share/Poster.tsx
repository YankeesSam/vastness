import { useEffect, useMemo, useRef, useState } from "react";
import { AU_KM } from "../../core/constants";
import { POSTER_LENGTHS, posterName, posterStops, posterSvg } from "../../core/poster";
import type { StateFn } from "../../core/sky/ground";
import { formatUtc } from "../../core/time/scales";
import { WALK_PLANETS } from "../../core/walk";
import aboutStyles from "../about/About.module.css";
import { loadEphemeris } from "../assets/loader";
import { viewStore } from "../store/view";
import walkStyles from "../walk/Walk.module.css";
import styles from "./Share.module.css";

// T-261 (VN-WEB-009): a printable true-scale strip of the planets' distances from the Sun on the date shown. Pick a
// paper length; Neptune's distance that day spans it, and the strip downloads as an SVG sized in millimetres, with
// the scale, the date and the credits. Made in the browser: nothing is sent anywhere.

export interface PosterProps {
  onClose(): void;
  /** Heliocentric states; by default the app's ephemeris, loaded for t. */
  state?: StateFn;
  /** TDB seconds since J2000; by default the time shown. */
  t?: number;
  save?: (blob: Blob, name: string) => void;
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Poster({ onClose, state: given, t: givenT, save = download }: PosterProps) {
  const [t] = useState(() => givenT ?? viewStore.getState().t);
  const [state, setState] = useState<StateFn | null>(() => given ?? null);
  const [lengthMm, setLengthMm] = useState(POSTER_LENGTHS[0]!.mm);
  const [status, setStatus] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (given) return;
    let live = true;
    void loadEphemeris().then(async (eph) => {
      const ids = WALK_PLANETS.filter((id) => eph.has(id));
      await eph.load(t, ids);
      if (live) setState(() => (id: number, at: number, out: Float64Array) => eph.state(id, at, out) === "ok");
    });
    return () => {
      live = false;
    };
  }, [given, t]);

  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const strip = useMemo(() => (state ? posterStops(state, t, lengthMm) : null), [state, t, lengthMm]);
  const day = formatUtc(t, 0).slice(0, 10);

  const saveStrip = () => {
    if (!strip) return;
    const name = posterName(t, lengthMm);
    save(new Blob([posterSvg(strip, t)], { type: "image/svg+xml" }), name);
    setStatus(`Saved ${name}`);
  };

  return (
    <div className={aboutStyles.backdrop} onClick={onClose}>
      <div
        className={aboutStyles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="poster-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="poster-title">Printable scale strip</h2>
        <p>
          The planets at their distances from the Sun on {day}, true to scale along a strip of paper: Neptune's distance
          that day spans the paper. It saves as an SVG; print it at 100% for the scale to hold.
        </p>
        <p className={styles.exportRow}>
          <label>
            Paper length{" "}
            <select value={lengthMm} onChange={(e) => setLengthMm(Number(e.currentTarget.value))}>
              {POSTER_LENGTHS.map((p) => (
                <option key={p.mm} value={p.mm}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!strip} onClick={saveStrip}>
            Save SVG
          </button>
        </p>
        {!strip ? (
          <p>{state ? "Neptune's position is not known on this day." : "Loading the planets' positions…"}</p>
        ) : (
          <>
            <table className={walkStyles.stops} aria-label="Planets along the strip">
              <thead>
                <tr>
                  <th scope="col">Planet</th>
                  <th scope="col">From the Sun</th>
                  <th scope="col">On the paper</th>
                </tr>
              </thead>
              <tbody>
                {strip.stops.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">{s.name}</th>
                    <td>{(s.sunKm / AU_KM).toPrecision(3)} AU</td>
                    <td>{s.mm.toFixed(1)} mm</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className={styles.exportNote}>
              1 mm on the paper is {(strip.kmPerMm / 1e6).toPrecision(3)} million km; 1 AU is{" "}
              {(AU_KM / strip.kmPerMm).toFixed(2)} mm.
            </p>
          </>
        )}
        <p className={styles.status} role="status">
          {status}
        </p>
        <button ref={closeRef} type="button" className={aboutStyles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
