import { useEffect, useMemo, useState } from "react";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { formatLightTime } from "../../core/readouts";
import { exchangeFor, type Exchange } from "../../scene/signal/signal";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-088 (VN-EXT-004): send a command from Earth to the selected spacecraft and follow it and the reply in
// simulation time. "Each leg in 10 s" sets the time rate so one leg lasts 10 real seconds; "True speed" sets 1 s/s.

const LEG_REAL_S = 10;
const RETRY_MS = 250;

export function commandText(x: Exchange | "loading" | null, name: string, t: number): string {
  if (x === "loading") return "Working out the light-time…";
  if (x === null) return `No exact position for ${name} along the way, so the command cannot be followed.`;
  if (t < x.sent) return "Time is before the command was sent.";
  if (t < x.up) return `Command on its way: reaches ${name} in ${formatLightTime(x.up - t)}.`;
  if (t < x.down) return `Reply on its way: reaches Earth in ${formatLightTime(x.down - t)}.`;
  return `Reply received after ${formatLightTime(x.down - x.sent)}: ${formatLightTime(x.up - x.sent)} out and ${formatLightTime(x.down - x.up)} back.`;
}

export function SignalControl({ craft, name, eph }: { craft: number; name: string; eph: Ephemeris }) {
  const command = useView((s) => (s.command?.craft === craft ? s.command : null));
  // a settled answer is kept for this command; "loading" (the ephemeris fetching a chunk) is asked again shortly
  const [retry, setRetry] = useState(0);
  const x = useMemo(() => (command ? exchangeFor(eph, command) : null), [eph, command, retry]);
  useEffect(() => {
    if (x !== "loading") return;
    const timer = setTimeout(() => setRetry((n) => n + 1), RETRY_MS);
    return () => clearTimeout(timer);
  }, [x, retry]);
  const text = useView((s) => (command ? commandText(x, name, s.t) : null));
  const st = viewStore.getState();
  return (
    <section className={styles.mission} aria-labelledby="command-heading">
      <h4 id="command-heading" className={styles.section}>
        Command and reply
      </h4>
      <p>
        <button type="button" onClick={() => st.sendCommand(craft)}>
          Send a command
        </button>{" "}
        {command && (
          <>
            {x !== null && x !== "loading" && (
              <button
                type="button"
                onClick={() => {
                  st.setRate((x.up - x.sent) / LEG_REAL_S);
                  st.setPaused(false);
                }}
              >
                Each leg in {LEG_REAL_S} s
              </button>
            )}{" "}
            <button type="button" onClick={() => st.setRate(1)}>
              True speed
            </button>{" "}
            <button type="button" onClick={() => st.sendCommand(null)}>
              Stop
            </button>
          </>
        )}
      </p>
      <p aria-live="polite" className={styles.note}>
        {text ??
          `Send a command from Earth and watch it travel to ${name} at the speed of light and the reply come back.`}
      </p>
    </section>
  );
}
