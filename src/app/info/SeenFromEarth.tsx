import { useEffect, useState } from "react";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { lightTime } from "../../core/lighttime";
import { formatLightTime, READOUT_INTERVAL_MS } from "../../core/readouts";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-221 (VN-SCN-012): while the "Where Earth sees them" layer is on, the object is drawn where an observer at Earth's
// centre sees it, at its place one light-time (VN-INF-015) ago; this says how long ago that was.

const EARTH = 399;

/** How long ago the drawn place was, s, or null where the ephemeris has no state for it. */
export function drawnAgo(eph: Ephemeris, id: number, t: number): number | null {
  const earth = new Float64Array(6);
  if (eph.state(EARTH, t, earth) !== "ok") return null;
  const r = lightTime(eph, id, t, earth, new Float64Array(6));
  return r.status === "ok" ? r.tau : null;
}

export function SeenFromEarth({ selection, name, eph }: { selection: number; name: string; eph: Ephemeris }) {
  const [tau, setTau] = useState<number | null>(null);
  useEffect(() => {
    const update = () => {
      const next = drawnAgo(eph, selection, viewStore.getState().t);
      setTau((prev) => (prev !== null && next !== null && Math.round(prev) === Math.round(next) ? prev : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection]);
  if (tau === null) return null;
  return (
    <p className={styles.note} data-drawn-ago={Math.round(tau)}>
      Drawn where Earth sees it: at its place {formatLightTime(tau)} ago, when the light now reaching Earth left {name}.
      Its orbit, trail and these read-outs are where it is now.
    </p>
  );
}
