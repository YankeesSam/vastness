import { useEffect, useState } from "react";
import { AU_KM } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import {
  EARTH,
  extremes,
  sampleProfile,
  windowSpan,
  type Extreme,
  type Profile,
  type ProfileWindow,
} from "../../core/profile";
import { formatDistance, formatSpeed, MILE_KM, READOUT_INTERVAL_MS, type DistanceUnit } from "../../core/readouts";
import { formatUtc } from "../../core/time/scales";
import { LineChart } from "../charts/LineChart";
import chart from "../charts/Chart.module.css";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-229 (VN-INF-018, W-066): the selected object's heliocentric speed and its distances from the Sun and Earth over
// its stored span (or 10 years or a year around the time shown), charted on request from the ephemeris. The time
// shown is a cursor; a click on a chart, or a date in the summary, moves the time there.

/** The catalog types the chart is offered for. */
export const PROFILE_TYPES = new Set(["planet", "moon", "dwarf", "asteroid", "comet", "spacecraft"]);

const WINDOWS: readonly { id: ProfileWindow; label: string }[] = [
  { id: "whole", label: "Whole stored span" },
  { id: "10y", label: "10 years around the time shown" },
  { id: "1y", label: "The year around the time shown" },
];

const day = (t: number): string => formatUtc(t, 0).slice(0, 10);

function useTimeShown(): number {
  const [t, setT] = useState(() => viewStore.getState().t);
  useEffect(() => {
    const timer = setInterval(() => setT(viewStore.getState().t), READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
  return t;
}

const go = (t: number) => viewStore.getState().setTime(t);

function When({ e }: { e: Extreme }) {
  return (
    <button type="button" onClick={() => go(e.t)} title="Go to this time">
      {day(e.t)}
    </button>
  );
}

function Range({
  what,
  values,
  t,
  fmt,
}: {
  what: string;
  values: Float64Array;
  t: Float64Array;
  fmt(v: number): string;
}) {
  const x = extremes(t, values);
  if (!x) return null;
  return (
    <li>
      {what}: least {fmt(x.min.value)} on <When e={x.min} />, greatest {fmt(x.max.value)} on <When e={x.max} />
    </li>
  );
}

function scaled(v: Float64Array, k: number): Float64Array {
  return v.map((x) => x / k);
}

export interface ProfileChartProps {
  selection: number;
  name: string;
  eph: Ephemeris;
  units: DistanceUnit;
  spacecraft: boolean;
}

export function ProfileChart({ selection, name, eph, units, spacecraft }: ProfileChartProps) {
  const [open, setOpen] = useState(false);
  const [spanKind, setSpanKind] = useState<ProfileWindow>(spacecraft ? "whole" : "10y");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  const cursor = useTimeShown();

  useEffect(() => {
    if (!open) return;
    const coverage = eph.coverage(selection);
    const span = coverage && windowSpan(coverage, viewStore.getState().t, spanKind);
    if (!span) return;
    let live = true;
    setProfile(null);
    setFailed(false);
    sampleProfile(eph, selection, span)
      .then((p) => live && setProfile(p))
      .catch((e: unknown) => {
        console.error("speed and distance chart:", e);
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [open, eph, selection, spanKind]);

  if (!eph.coverage(selection)) return null;
  const speedUnit = units === "mi" ? "mi/s" : "km/s";
  return (
    <section className={styles.mission} aria-labelledby="profile-heading" data-profile={profile ? "ready" : "none"}>
      <h4 id="profile-heading" className={styles.section}>
        Speed and distance
      </h4>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>
          Chart speed and distance
        </button>
      ) : (
        <>
          <label className={styles.units}>
            <span className={styles.pick}>Span</span>
            <select
              aria-label="Chart span"
              value={spanKind}
              onChange={(e) => setSpanKind(e.target.value as ProfileWindow)}
            >
              {WINDOWS.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
          {failed ? (
            <p data-muted>The positions for this chart could not be loaded.</p>
          ) : !profile ? (
            <p data-muted>Loading positions…</p>
          ) : (
            <>
              <LineChart
                label={`${name}: speed around the Sun`}
                t={profile.t}
                unit={speedUnit}
                series={[
                  {
                    label: `Speed around the Sun (${speedUnit})`,
                    values: units === "mi" ? scaled(profile.speed, MILE_KM) : profile.speed,
                  },
                ]}
                cursor={cursor}
                onPick={go}
              />
              <LineChart
                label={`${name}: distance from the Sun${profile.earth ? " and from Earth" : ""}`}
                t={profile.t}
                unit="AU"
                series={[
                  // Earth's line first, so the Sun's is drawn over it where the two coincide far out
                  ...(profile.earth
                    ? [{ label: "From Earth (AU)", values: scaled(profile.earth, AU_KM), colour: "#e0a24a" }]
                    : []),
                  { label: "From the Sun (AU)", values: scaled(profile.sun, AU_KM), colour: "var(--accent)" },
                ]}
                cursor={cursor}
                onPick={go}
              />
              <ul className={chart.summary} aria-label="Chart summary">
                <Range what="Speed" values={profile.speed} t={profile.t} fmt={(v) => formatSpeed(v, units)} />
                <Range what="From the Sun" values={profile.sun} t={profile.t} fmt={(v) => formatDistance(v, units)} />
                {profile.earth && selection !== EARTH && (
                  <Range what="From Earth" values={profile.earth} t={profile.t} fmt={(v) => formatDistance(v, units)} />
                )}
              </ul>
              <p className={styles.note}>
                {profile.t.length} samples from the ephemeris, {day(profile.t[0]!)} to {day(profile.t.at(-1)!)}. Steps
                in the speed are gravity assists and burns; click a chart to go to that time.
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
