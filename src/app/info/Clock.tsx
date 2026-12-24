import { useEffect, useRef, useState } from "react";
import { CLOCK_BODIES, clockRate, createClockRate, integrateClock, type StateOf } from "../../core/clocks";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { formatUtc } from "../../core/time/scales";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-282 (VN-INF-024): the selected spacecraft's clock against clocks on Earth: the rate at the time shown, and on
// request what it has gained or lost over its stored track up to then (an orbiter with years of two-hour orbits takes
// a few seconds to add up, and an old mission's track has to be fetched).

const DAY_S = 86_400;
const day = (t: number): string => formatUtc(t, 0).slice(0, 10);

function duration(s: number): string {
  const a = Math.abs(s);
  const [v, unit] = a >= 1 ? [a, "seconds"] : a >= 1e-3 ? [a * 1e3, "milliseconds"] : [a * 1e6, "microseconds"];
  return `${Number(v.toPrecision(3))} ${unit}`;
}

export const rateText = (rate: number): string => `${rate < 0 ? "loses" : "gains"} ${duration(rate * DAY_S)} a day`;
export const gainText = (s: number): string => `${s < 0 ? "Behind" : "Ahead of"} Earth's clocks by ${duration(s)}`;

type Total = { progress: number } | { gained: number; from: number; to: number } | "failed" | null;

export function Clock({ craft, name, eph }: { craft: number; name: string; eph: Ephemeris }) {
  const [rate, setRate] = useState<string | null>(null);
  const [total, setTotal] = useState<Total>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const stateOf: StateOf = (id, t, out, o) => eph.state(id, t, out, o) === "ok";
  useEffect(() => {
    const r = createClockRate();
    const update = () => setRate(clockRate(stateOf, craft, viewStore.getState().t, r) ? rateText(r.rate) : null);
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, craft]);

  const run = async () => {
    const from = eph.coverage(craft)?.start;
    const to = viewStore.getState().t;
    if (from === undefined || to <= from) return setTotal("failed");
    setTotal({ progress: 0 });
    try {
      const gained = await integrateClock((t, out) => clockRate(stateOf, craft, t, out), from, to, {
        load: (t) => eph.load(t, [craft, ...CLOCK_BODIES]),
        onProgress: async (progress) => {
          if (!live.current) throw new Error("closed");
          setTotal({ progress });
          await new Promise((r) => setTimeout(r));
        },
      });
      if (live.current) setTotal(gained === null ? "failed" : { gained, from, to });
    } catch {
      if (live.current) setTotal("failed");
    }
  };

  if (rate === null) return null;
  const running = total !== null && total !== "failed" && "progress" in total;
  return (
    <section className={styles.mission} aria-labelledby="clock-heading" data-clock={craft}>
      <h4 id="clock-heading" className={styles.section}>
        Clock
      </h4>
      <p data-testid="clock-rate">
        A clock on {name} {rate} against clocks on Earth.
      </p>
      {total === "failed" && <p data-muted>It could not be added up: part of the track is missing.</p>}
      {total !== null && total !== "failed" && "gained" in total && (
        <p data-testid="clock-total">
          {gainText(total.gained)} at {day(total.to)}, counted from {day(total.from)}, where its stored track begins.
        </p>
      )}
      {running ? (
        <p role="status" data-muted>
          Adding up… {Math.round(100 * total.progress)} %
        </p>
      ) : (
        <p>
          <button type="button" onClick={() => void run()}>
            {total === null || total === "failed" ? "Add it up since launch" : "Add it up to the time shown"}
          </button>
        </p>
      )}
      <small className={styles.note}>
        Clocks run slower deep in gravity and at speed (relativity). Worked out from the stored track, with the gravity
        of the Sun, planets and Moon, against Terrestrial Time, the time kept at sea level on Earth.
      </small>
    </section>
  );
}
