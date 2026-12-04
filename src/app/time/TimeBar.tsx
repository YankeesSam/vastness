import { useState, type ReactNode } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { PLANET_COVERAGE, rateIndex, rateLabel, RATE_LADDER } from "../../core/time/clock";
import { viewStore, type ViewState } from "../store/view";
import { Popover } from "../ui/Popover";
import styles from "./TimeBar.module.css";
import { browserOffset, formatTimeLabel, inputValue, tdbFromInput, type OffsetFn, type Zone } from "./zone";

// VN-TIM-001..004: the bottom time bar. The simulation time in UTC (or local time), a picker that moves to any
// instant in the planets' coverage, play/pause, reverse, slower/faster along the named rates, and Now. It re-renders
// once per shown second. Times outside a spacecraft's coverage are allowed; the info panel says why
// it is not drawn (VN-EPH-007).

export interface TimeBarProps {
  className?: string | undefined;
  /** The view store (tests pass their own). */
  store?: StoreApi<ViewState>;
  /** The local zone's offset (tests pass a fixed one). */
  offsetMinutes?: OffsetFn;
  /** A first row (the timeline, VN-TIM-005). */
  children?: ReactNode;
  /** UTC or local display, when the caller keeps it (a preference, VN-GEN-008); otherwise the bar keeps its own. */
  zone?: Zone;
  onZone?: (zone: Zone) => void;
  /**
   * T-154 (VN-PRF-005): the phone layout in two rows: the time (a button opening the timeline, the picker and the
   * zone) with Now beside it; then playback and rate.
   */
  compact?: boolean | undefined;
}

/** T-153 (VN-ACC-001): the skip link's target. */
export const TIME_BAR_ID = "time-bar";

export function TimeBar({
  className,
  store = viewStore,
  offsetMinutes = browserOffset,
  children,
  zone: zoneProp,
  onZone,
  compact = false,
}: TimeBarProps) {
  const [ownZone, setOwnZone] = useState<Zone>("utc");
  const zone = zoneProp ?? ownZone;
  const setZone = (z: Zone) => (onZone ? onZone(z) : setOwnZone(z));
  // Strings, so the bar re-renders once per shown second and not per frame.
  const shown = useStore(store, (s) => inputValue(s.t, zone, offsetMinutes));
  const label = useStore(store, (s) => formatTimeLabel(s.t, zone, offsetMinutes));
  const utc = useStore(store, (s) => inputValue(s.t, "utc"));
  const rate = useStore(store, (s) => s.rate);
  const paused = useStore(store, (s) => s.paused);
  const [draft, setDraft] = useState<string | null>(null);
  const actions = store.getState();

  const commit = () => {
    if (draft === null) return;
    const t = tdbFromInput(draft, zone, offsetMinutes);
    if (t !== null) actions.setTime(t);
    setDraft(null);
  };

  const index = rateIndex(rate);
  const picker = (
    <>
      <input
        type="datetime-local"
        step="1"
        aria-label="Date and time"
        min={inputValue(PLANET_COVERAGE.start, zone, offsetMinutes)}
        max={inputValue(PLANET_COVERAGE.end, zone, offsetMinutes)}
        value={draft ?? shown}
        onFocus={() => setDraft(inputValue(store.getState().t, zone, offsetMinutes))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(null);
        }}
      />
      <select aria-label="Time zone" value={zone} onChange={(e) => setZone(e.target.value as Zone)}>
        <option value="utc">UTC</option>
        <option value="local">Local</option>
      </select>
    </>
  );
  const now = (
    <button type="button" onClick={() => actions.now()}>
      Now
    </button>
  );
  const playback = (
    <div className={styles.controls} role="group" aria-label="Playback">
      <button type="button" aria-label="Reverse" aria-pressed={rate < 0} onClick={actions.reverse}>
        ⇄
      </button>
      <button type="button" aria-label="Slower" onClick={actions.slower}>
        «
      </button>
      <button type="button" aria-label={paused ? "Play" : "Pause"} onClick={actions.togglePlay}>
        {paused ? "▶" : "❚❚"}
      </button>
      <button type="button" aria-label="Faster" onClick={actions.faster}>
        »
      </button>
      <select
        aria-label="Rate"
        value={String(index)}
        onChange={(e) => {
          const rung = RATE_LADDER[Number(e.target.value)];
          if (rung) actions.setRate(rate < 0 ? -rung.rate : rung.rate);
        }}
      >
        {index < 0 && <option value="-1">{rateLabel(rate)}</option>}
        {RATE_LADDER.map((r, i) => (
          <option key={r.name} value={String(i)}>
            {rate < 0 ? `−${r.name}` : r.name}
          </option>
        ))}
      </select>
      {/* T-155: one rate read-out: the select shows the rate, this only says when time stands still */}
      <span className={styles.state}>{paused ? "Paused" : ""}</span>
      {!compact && now}
    </div>
  );
  const time = (
    <time dateTime={utc + "Z"} className={styles.label}>
      {label}
    </time>
  );
  const footer = `${className ?? ""} ${styles.bar} ${compact ? styles.compact : ""}`;
  // T-155: one time read-out: the time is the button that opens the picker (and, on a phone, the timeline)
  const timePicker = (
    <Popover
      label="Time picker"
      button={time}
      buttonLabel={`Change time, ${label}`}
      className={styles.timeWrap}
      buttonClassName={styles.timeButton}
    >
      <div className={styles.picker}>
        {compact && children}
        {picker}
      </div>
    </Popover>
  );
  if (compact)
    return (
      <footer id={TIME_BAR_ID} tabIndex={-1} className={footer} aria-label="Time">
        <div className={styles.row}>
          {timePicker}
          {now}
        </div>
        {playback}
      </footer>
    );
  return (
    <footer id={TIME_BAR_ID} tabIndex={-1} className={footer} aria-label="Time">
      {children}
      <div className={styles.main}>
        {timePicker}
        {playback}
      </div>
    </footer>
  );
}
