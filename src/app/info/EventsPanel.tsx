import { useCallback, useEffect, useRef, useState } from "react";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import {
  findEvents,
  loadWindow,
  positionsFrom,
  stepEvent,
  type CatalogEventIn,
  type SkyEvent,
} from "../../core/events";
import { formatUtc } from "../../core/time/scales";
import { loadEphemeris } from "../assets/loader";
import { CATALOG } from "../catalog";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-246 (VN-INF-021): the events finder. Eclipses, oppositions, conjunctions (src/core/events.ts, from the ephemeris)
// and the catalog's flybys and arrivals within WINDOW of the time shown, each with a jump to its time (the clock
// pauses there); next and previous step from the time shown, searching again around it past the list's ends.

/** Half-width of the searched window, s: a year each side. */
export const WINDOW = 365.25 * 86_400;

/** Every spacecraft's dated catalog events with its ID and name. */
export function catalogEvents(): CatalogEventIn[] {
  return CATALOG.objects.flatMap((o) =>
    (o.events ?? []).map((e) => ({ id: o.id, name: o.name, date: e.date, kind: e.kind, label: e.label })),
  );
}

const when = (t: number): string => `${formatUtc(t, 0).slice(0, 16).replace("T", " ")} UTC`;

function jump(t: number): void {
  viewStore.getState().setPaused(true);
  viewStore.getState().setTime(t);
}

interface Found {
  start: number;
  end: number;
  events: SkyEvent[];
}

async function search(eph: Ephemeris, centre: number): Promise<Found> {
  const start = centre - WINDOW;
  const end = centre + WINDOW;
  await loadWindow(eph, start, end);
  return { start, end, events: findEvents(positionsFrom(eph), start, end, catalogEvents(), (id) => eph.has(id)) };
}

export function EventsPanel({ ephemeris }: { ephemeris?: Promise<Ephemeris> }) {
  const [eph, setEph] = useState<Ephemeris | null>(null);
  const [failed, setFailed] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (ephemeris ?? loadEphemeris()).then((e) => live && setEph(e)).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [ephemeris]);

  const run = useCallback(
    async (centre: number): Promise<Found | null> => {
      if (!eph) return null;
      setBusy(true);
      try {
        const f = await search(eph, centre);
        setFound(f);
        return f;
      } catch {
        setFailed(true);
        return null;
      } finally {
        setBusy(false);
      }
    },
    [eph],
  );

  useEffect(() => {
    if (eph) void run(viewStore.getState().t);
  }, [eph, run]);

  const step = async (dir: 1 | -1) => {
    const t = viewStore.getState().t;
    let f = found;
    let e = f ? stepEvent(f.events, t, dir) : undefined;
    // outside the list (or past its last event): search again around the time shown
    if (!f || !e || t < f.start || t > f.end) {
      f = await run(t);
      e = f ? stepEvent(f.events, t, dir) : undefined;
    }
    if (e) jump(e.t);
  };

  // the first event after the time of the search, scrolled into view
  const upcoming = found ? found.events.findIndex((e) => e.t >= (found.start + found.end) / 2) : -1;
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const li = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    li?.scrollIntoView?.({ block: "nearest" });
  }, [found]);

  if (failed) return <p className={styles.note}>The ephemeris could not be loaded, so no events can be found.</p>;
  return (
    <div data-events={found?.events.length ?? -1}>
      <p className={styles.note}>
        Eclipses, oppositions and conjunctions as seen from Earth's centre, and mission flybys and arrivals, within a
        year of {found ? when((found.start + found.end) / 2).slice(0, 10) : "the time shown"}.
      </p>
      <div className={styles.imageNav}>
        <button type="button" onClick={() => void step(-1)} disabled={!eph}>
          Previous event
        </button>
        <button type="button" onClick={() => void run(viewStore.getState().t)} disabled={!eph || busy}>
          Search around the time shown
        </button>
        <button type="button" onClick={() => void step(1)} disabled={!eph}>
          Next event
        </button>
      </div>
      {found === null ? (
        <p className={styles.note} role="status">
          Searching…
        </p>
      ) : (
        <ul className={styles.list} aria-label="Events" ref={listRef}>
          {found.events.map((e, i) => (
            <li key={`${e.t}-${e.label}`} data-event={e.kind} aria-current={i === upcoming ? "true" : undefined}>
              <button type="button" aria-label={`Go to ${e.label}, ${when(e.t)}`} onClick={() => jump(e.t)}>
                Go
              </button>{" "}
              {when(e.t)}: {e.label}
              {e.detail && e.kind === "conjunction" ? ` (${e.detail})` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
