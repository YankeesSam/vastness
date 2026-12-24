import { useEffect, useRef, useState } from "react";
import { ambientStops, nextStop, type AmbientStop } from "../../core/camera/ambient";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { createReadout, formatDistance, readouts, type DistanceUnit } from "../../core/readouts";
import { loadDsn, dsnCache } from "../assets/dsn";
import { loadEphemeris } from "../assets/loader";
import { ensureSpaceWeather, spaceWeatherCache } from "../assets/spaceweather";
import { CATALOG } from "../catalog";
import { viewStore } from "../store/view";
import styles from "./Ambient.module.css";

// T-281 (VN-UI-011): ambient mode (`?ambient=1` or the menu), for a second monitor or a wall: no interface, a camera
// that moves slowly between what is happening at the time shown, and a caption naming each. While it is up it turns on
// the layers that show the storms and the antenna links and drops the selection's lines; leaving puts them back. Any
// key, press, wheel turn or real move of the pointer leaves. The camera's slow flight and turn are in the scene's
// Controls (ViewState.ambient); with reduced motion it cuts from one to the next and holds still.

/** How long each stop is shown, its flight included. */
export const STOP_S = 24;
/** The hand that chose the menu item may still be moving; after this, a move of more than MOVE_PX leaves. */
const GRACE_MS = 1500;
const MOVE_PX = 12;

const OPERATING = CATALOG.objects.filter((o) => o.type === "spacecraft" && o.status?.state === "operating");

/** The operating spacecraft whose stored track covers t. */
const craftAt = (eph: Ephemeris | null, t: number) =>
  OPERATING.filter((o) => {
    const c = eph?.has(o.id) ? eph.coverage(o.id) : null;
    return c !== null && t >= c.start && t <= c.end;
  });

/** "674,000,000 km from Earth", for a stop at a spacecraft. */
function distanceText(eph: Ephemeris | null, id: number, units: DistanceUnit): string | null {
  if (!eph || id >= 0) return null;
  const t = viewStore.getState().t;
  const body = new Float64Array(6);
  const earth = new Float64Array(6);
  if (eph.state(id, t, body) !== "ok" || eph.state(399, t, earth) !== "ok") return null;
  const km = readouts(body, earth, createReadout()).earthKm;
  // three figures: a caption read from across a room
  const p = 10 ** (Math.floor(Math.log10(km)) - 2);
  return `${formatDistance(units === "au" ? km : Math.round(km / p) * p, units)} from Earth`;
}

export function Ambient({ units, onLeave }: { units: DistanceUnit; onLeave: () => void }) {
  const [stop, setStop] = useState<AmbientStop | null>(null);
  const [distance, setDistance] = useState<string | null>(null);
  const eph = useRef<Ephemeris | null>(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;

  useEffect(() => {
    const s = viewStore.getState();
    const before = { selection: s.selection, spaceweather: s.layers.spaceweather, dsn: s.layers.dsn };
    s.select(null);
    s.setLayer("spaceweather", true);
    s.setLayer("dsn", true);

    const seen = new Set<string>();
    const go = () => {
      const v = viewStore.getState();
      const next = nextStop(
        ambientStops({
          t: v.t,
          sw: spaceWeatherCache.current,
          dsn: dsnCache.current,
          craft: craftAt(eph.current, v.t),
        }),
        seen,
      );
      setStop(next);
      v.setTarget(next.target, next.distanceKm);
    };
    let live = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    // whatever cannot be loaded is left out of the round
    void Promise.allSettled([loadEphemeris().then((e) => (eph.current = e)), ensureSpaceWeather(), loadDsn()]).then(
      () => {
        if (!live) return;
        go();
        timer = setInterval(go, STOP_S * 1000);
      },
    );
    return () => {
      live = false;
      clearInterval(timer);
      const v = viewStore.getState();
      v.select(before.selection);
      v.setLayer("spaceweather", before.spaceweather);
      v.setLayer("dsn", before.dsn);
    };
  }, []);

  useEffect(() => {
    const update = () => setDistance(stop ? distanceText(eph.current, stop.target, units) : null);
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [stop, units]);

  useEffect(() => {
    const began = performance.now();
    let from: { x: number; y: number } | null = null;
    // the input that leaves does nothing else
    const out = (e: Event) => {
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      leave.current();
    };
    const move = (e: PointerEvent) => {
      if (performance.now() - began < GRACE_MS) return;
      from ??= { x: e.clientX, y: e.clientY };
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > MOVE_PX) leave.current();
    };
    const options = { capture: true, passive: false };
    const events = ["keydown", "pointerdown", "wheel"] as const;
    for (const name of events) window.addEventListener(name, out, options);
    window.addEventListener("pointermove", move, true);
    return () => {
      for (const name of events) window.removeEventListener(name, out, options);
      window.removeEventListener("pointermove", move, true);
    };
  }, []);

  const note = [stop?.note, distance].filter(Boolean).join(" · ");
  return (
    <div className={styles.ambient} data-testid="ambient" data-stop={stop?.key}>
      {stop && (
        <p className={styles.caption}>
          <strong>{stop.title}</strong>
          {note && <span>{note}</span>}
        </p>
      )}
    </div>
  );
}
