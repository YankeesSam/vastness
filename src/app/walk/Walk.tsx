import { useEffect, useMemo, useRef, useState } from "react";
import { AU_KM } from "../../core/constants";
import type { StateFn } from "../../core/sky/ground";
import { formatUtc } from "../../core/time/scales";
import {
  addFix,
  announcement,
  passedStops,
  startWalk,
  WALK_PLANETS,
  WALK_SCALES_KM,
  walkLength,
  walkStops,
  type Walked,
} from "../../core/walk";
import aboutStyles from "../about/About.module.css";
import { loadEphemeris } from "../assets/loader";
import { viewStore } from "../store/view";
import styles from "./Walk.module.css";

// T-253 (VN-UI-009): the solar-system walk. Pick how far Neptune is (its distance from the Sun on the day shown as a
// walk of N km), start where the Sun would be and walk; the phone's GPS adds up the distance walked, and each planet
// is announced (on screen, and spoken when asked) as the walk passes its distance that day. The location stays in
// this tab: it is not stored, shared or sent anywhere.

export type WalkGeolocation = Pick<Geolocation, "watchPosition" | "clearWatch">;

export interface WalkProps {
  onClose(): void;
  /** Heliocentric states; by default the app's ephemeris, loaded for t. */
  state?: StateFn;
  /** The day, TDB seconds since J2000; by default the time shown. */
  t?: number;
  /** null where the browser has none. */
  geolocation?: WalkGeolocation | null;
  /** Says a line aloud; null where the browser cannot. */
  speak?: ((text: string) => void) | null;
}

const browserGeo = (): WalkGeolocation | null =>
  typeof navigator !== "undefined" && navigator.geolocation ? navigator.geolocation : null;

const browserSpeak = (): ((text: string) => void) | null =>
  typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined"
    ? (text) => window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
    : null;

const GEO_ERRORS: Record<number, string> = {
  1: "Location was refused. Allow it for this page to measure the walk.",
  2: "The location is not available just now (no GPS fix).",
  3: "The location took too long to come.",
};

export function Walk({ onClose, state: given, t: givenT, geolocation, speak: givenSpeak }: WalkProps) {
  const [t] = useState(() => givenT ?? viewStore.getState().t);
  const geo = useMemo(() => (geolocation === undefined ? browserGeo() : geolocation), [geolocation]);
  const speakFn = useMemo(() => (givenSpeak === undefined ? browserSpeak() : givenSpeak), [givenSpeak]);
  const [state, setState] = useState<StateFn | null>(() => given ?? null);
  const [scaleKm, setScaleKm] = useState<number>(WALK_SCALES_KM[0]);
  const [spoken, setSpoken] = useState(true);
  const [walk, setWalk] = useState<Walked | null>(null);
  const [said, setSaid] = useState("");
  const [error, setError] = useState("");
  const watch = useRef<number | null>(null);
  const announced = useRef(0);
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

  const stopWatch = () => {
    if (watch.current !== null) geo?.clearWatch(watch.current);
    watch.current = null;
  };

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
      stopWatch();
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const stops = useMemo(() => (state ? walkStops(state, t, scaleKm) : null), [state, t, scaleKm]);
  const walkedKm = walk?.km ?? 0;
  const passed = stops ? passedStops(stops, walkedKm) : [];

  // each newly passed planet is said once, in order
  useEffect(() => {
    if (!walk || passed.length <= announced.current) return;
    const fresh = passed.slice(announced.current);
    announced.current = passed.length;
    for (const s of fresh) {
      const line = announcement(s);
      setSaid(line);
      if (spoken) speakFn?.(line);
    }
  }, [walk, passed, spoken, speakFn]);

  const start = () => {
    if (!geo) return;
    setError("");
    setSaid("");
    announced.current = 0;
    setWalk(startWalk());
    watch.current = geo.watchPosition(
      (p) => {
        setError("");
        setWalk((w) =>
          addFix(w ?? startWalk(), {
            lat: p.coords.latitude,
            lon: p.coords.longitude,
            accuracy: p.coords.accuracy,
            time: p.timestamp,
          }),
        );
      },
      (e) => {
        setError(GEO_ERRORS[e.code] ?? "The location could not be read.");
        // a refusal ends the walk; a fix lost for a while (indoors, under trees) does not: the watch goes on
        if (e.code === 1) {
          stopWatch();
          setWalk(null);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  };

  const stop = () => {
    stopWatch();
    setWalk(null);
  };

  const walking = walk !== null;
  const day = formatUtc(t, 0).slice(0, 10);

  return (
    <div className={aboutStyles.backdrop} onClick={onClose}>
      <div
        className={aboutStyles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="walk-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="walk-title">Solar-system walk</h2>
        <p>
          Stand where the Sun would be and walk. The planets are placed at their distances from the Sun on {day}, on a
          scale where Neptune is the walk's end; the phone says when you reach each one.
        </p>
        <p className={styles.row}>
          <label>
            Neptune at{" "}
            <select value={scaleKm} disabled={walking} onChange={(e) => setScaleKm(Number(e.currentTarget.value))}>
              {[...WALK_SCALES_KM]
                .sort((a, b) => a - b)
                .map((k) => (
                  <option key={k} value={k}>
                    {k} km
                  </option>
                ))}
            </select>
          </label>
          {speakFn && (
            <label>
              <input type="checkbox" checked={spoken} onChange={(e) => setSpoken(e.currentTarget.checked)} /> Say each
              planet aloud
            </label>
          )}
        </p>
        {!stops ? (
          <p>{state ? "Neptune's position is not known on this day." : "Loading the planets' positions…"}</p>
        ) : (
          <table className={styles.stops} aria-label="Planets along the walk">
            <thead>
              <tr>
                <th scope="col">Planet</th>
                <th scope="col">From the Sun</th>
                <th scope="col">Along the walk</th>
              </tr>
            </thead>
            <tbody>
              {stops.map((s) => {
                const done = s.walkM <= walkedKm * 1000;
                return (
                  <tr key={s.id} data-passed={done ? "1" : "0"} className={done ? styles.passed : undefined}>
                    <th scope="row">
                      {done ? "✓ " : ""}
                      {s.name}
                    </th>
                    <td>{(s.sunKm / AU_KM).toPrecision(3)} AU</td>
                    <td>{walkLength(s.walkM)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className={styles.row}>
          {walking ? (
            <button type="button" onClick={stop}>
              Stop
            </button>
          ) : (
            <button type="button" disabled={!geo || !stops} onClick={start}>
              Start walking
            </button>
          )}
          {walking && <span className={styles.walked}>Walked {walkLength(walkedKm * 1000)}</span>}
        </p>
        {!geo && <p>This browser cannot give its location, so the walk cannot be measured here.</p>}
        {error && <p role="alert">{error}</p>}
        <p role="status" aria-live="polite">
          {said}
        </p>
        <p className={styles.note}>
          Your location is used only in this tab, to measure the distance walked; it is not stored or sent anywhere.
          Steps shorter than the GPS uncertainty, and anything faster than a run, are not counted.
        </p>
        <button ref={closeRef} type="button" className={aboutStyles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
