import { useEffect, useState } from "react";
import type { HazardFile, ScoutObject, SentryObject } from "../../core/neo/types";
import { loadHazard } from "../assets/neo";
import styles from "./InfoPanel.module.css";

// T-121 (VN-EXT-019): the impact hazard panel, shown while the layer is on: Sentry's objects with the highest
// cumulative Palermo scale (impact probability, Torino scale, years), Scout's unconfirmed new near-Earth objects with
// their scores (whose sampled orbits are drawn), and the fireball reports plotted on Earth.

export const SENTRY_URL = "https://cneos.jpl.nasa.gov/sentry/";
export const SCOUT_URL = "https://cneos.jpl.nasa.gov/scout/";
export const FIREBALL_URL = "https://cneos.jpl.nasa.gov/fireballs/";

/** An impact probability as "1 in 2,900" (to 2 figures), or "1 in under 2" for 50% or more. */
export function formatOdds(ip: number): string {
  if (!(ip > 0)) return "none listed";
  const n = 1 / ip;
  if (n < 2) return "1 in under 2";
  return `1 in ${Number(n.toPrecision(2)).toLocaleString("en-US")}`;
}

const fixed = (v: number | null, d: number, unit = ""): string => (v === null ? "not given" : `${v.toFixed(d)}${unit}`);

function Sentry({ o }: { o: SentryObject }) {
  return (
    <li>
      {o.fullname}: Palermo {fixed(o.ps_cum, 2)}
      {o.ts_max !== null && `, Torino ${o.ts_max}`}, impact {formatOdds(o.ip)} ({o.n_imp} possible,{" "}
      {o.range.replace("-", "–")})
      {o.diameter_km !== null &&
        `, about ${o.diameter_km < 1 ? `${Math.round(o.diameter_km * 1000)} m` : `${o.diameter_km} km`}`}
    </li>
  );
}

function Scout({ o }: { o: ScoutObject }) {
  return (
    <li>
      {o.name}: NEO {o.neo_score}%, PHA {o.pha_score}%{o.rating !== null && `, impact rating ${o.rating}`}
      {o.ca_dist_ld !== null && `, closest ${o.ca_dist_ld} lunar distances`}, {o.n_obs} observations over{" "}
      {fixed(o.arc_h, 1, " h")}
      {o.orbit === null && " (no orbit given)"}
    </li>
  );
}

export function HazardPanel({ file }: { file?: HazardFile }) {
  const [f, setF] = useState<HazardFile | null>(file ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (file) return;
    let live = true;
    loadHazard()
      .then((d) => live && setF(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [file]);
  if (failed) return <p>The impact hazard data could not be loaded.</p>;
  if (!f) return <p>Loading the impact hazard data…</p>;
  const ev = f.fireballs.events;
  const biggest = ev.reduce((a, b) => (b.impact_kt > a.impact_kt ? b : a), ev[0]!);
  return (
    <div>
      <h4 id="hazard-sentry" className={styles.section}>
        Sentry impact risk
      </h4>
      <p>
        The {f.sentry.kept} of {f.sentry.total} objects on <a href={SENTRY_URL}>Sentry</a>&apos;s list with the highest
        cumulative Palermo scale (below −2: no cause for concern; Torino 0: no hazard).
      </p>
      <details>
        <summary>Show the list</summary>
        <ul className={styles.list} aria-labelledby="hazard-sentry">
          {f.sentry.objects.map((o) => (
            <Sentry key={o.des} o={o} />
          ))}
        </ul>
      </details>
      <h4 id="hazard-scout" className={styles.section}>
        Scout new objects
      </h4>
      <p>
        {f.scout.objects.length} unconfirmed possible near-Earth objects from <a href={SCOUT_URL}>Scout</a>. Each blue
        ellipse is one of the many orbits that fit its few observations, not a measured orbit.
      </p>
      <details>
        <summary>Show the list</summary>
        <ul className={styles.list} aria-labelledby="hazard-scout">
          {f.scout.objects.map((o) => (
            <Scout key={o.name} o={o} />
          ))}
        </ul>
      </details>
      <h4 className={styles.section}>Fireballs</h4>
      <p>
        {ev.length} <a href={FIREBALL_URL}>fireballs</a> reported by US Government sensors since{" "}
        {ev.at(-1)?.date.slice(0, 4)} are marked on Earth, sized by estimated impact energy
        {f.fireballs.unlocated > 0 && ` (${f.fireballs.unlocated} more have no location)`}.
        {biggest &&
          ` The largest: ${biggest.impact_kt} kt on ${biggest.date.slice(0, 10)} at ${Math.abs(biggest.lat)}° ${biggest.lat < 0 ? "S" : "N"}, ${Math.abs(biggest.lon)}° ${biggest.lon < 0 ? "W" : "E"}.`}
      </p>
      <p className={styles.note}>
        {f.credit}; fetched {f.retrieved}.
      </p>
    </div>
  );
}
