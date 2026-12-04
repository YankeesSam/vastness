import {
  bodyName,
  isLocalNight,
  landingKindText,
  latLonText,
  sunElevation,
  type LandingSite,
} from "../../core/landings";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { isSafeUrl } from "../../core/catalog/schema";
import styles from "./InfoPanel.module.css";
import { useEffect, useState } from "react";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { createRoverState, drivenText, roverAt, TRAVERSE_SITES, type Traverse } from "../../core/traverse";
import { loadTraverse } from "../assets/traverse";
import { viewStore } from "../store/view";

// VN-EXT-029: a landing site's facts: what landed, when, where (the published coordinates with their frame and
// source), how well the point is known, and the mission's status.

/** T-140 (VN-EXT-031): the distance a rover has driven at the time shown, from its published traverse. */
function Driven({ site, load }: { site: number; load: (site: number) => Promise<Traverse> }) {
  const [tr, setTr] = useState<Traverse | null>(null);
  const [text, setText] = useState("Loading the traverse…");
  useEffect(() => {
    let live = true;
    load(site)
      .then((t) => live && setTr(t))
      .catch(() => live && setText("The traverse could not be loaded."));
    return () => {
      live = false;
    };
  }, [site, load]);
  useEffect(() => {
    if (!tr) return;
    const s = createRoverState();
    const update = () => setText(drivenText(tr, roverAt(tr, viewStore.getState().t, s)));
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [tr]);
  return (
    <>
      <dt>Driven</dt>
      <dd data-driven>
        {text}
        {tr && (
          <small className={styles.note}>
            From the mission's published waypoints ({tr.credit}, retrieved {tr.retrieved}); a waypoint's time is its
            sol, so the rover's position is good to about half a sol.
          </small>
        )}
      </dd>
    </>
  );
}

/**
 * T-155 (VN-INF-001): a note while the site is in local night (the Sun below its horizon), so a dark view of it is
 * expected. Follows the time shown.
 */
function LocalNight({ site, eph }: { site: LandingSite; eph: Ephemeris }) {
  const [below, setBelow] = useState<number | null>(null);
  useEffect(() => {
    const sun = new Float64Array(6);
    const body = new Float64Array(6);
    const update = () => {
      const t = viewStore.getState().t;
      const e =
        eph.state(10, t, sun) === "ok" && eph.state(site.body, t, body) === "ok"
          ? sunElevation(site, t, body, sun)
          : null;
      setBelow(e !== null && isLocalNight(e) ? Math.round(-e) : null);
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [site, eph]);
  if (below === null) return null;
  return (
    <p className={styles.note} data-local-night>
      Local night: the Sun is {below}° below the horizon at {site.name}, so the site is dark.
    </p>
  );
}

const STATUS = { operating: "Operating", ended: "Ended", failed: "Failed", unclear: "Unclear" } as const;

export function LandingFacts({
  site,
  load = loadTraverse,
  eph = null,
}: {
  site: LandingSite;
  /** For the local-night note (T-155); none while loading. */
  eph?: Ephemeris | null;
  /** Loads a traverse; tests pass their own. */
  load?: (site: number) => Promise<Traverse>;
}) {
  return (
    <section aria-labelledby="landing-heading">
      <h4 id="landing-heading" className={styles.section}>
        Landing
      </h4>
      <dl className={styles.readouts} aria-label="Landing facts">
        <dt>Landed</dt>
        <dd data-landed>
          {site.date} on {bodyName(site.body)}
        </dd>
        <dt>What</dt>
        <dd>{landingKindText(site)[0]!.toUpperCase() + landingKindText(site).slice(1)}</dd>
        <dt>Agency</dt>
        <dd>{site.agency}</dd>
        <dt>Coordinates</dt>
        <dd data-coordinates>
          {latLonText(site.lat, site.lon)}
          <small className={styles.note}>{site.frame}.</small>
          {site.uncertainty && <small className={styles.note}>{site.uncertainty}</small>}
        </dd>
        <dt>Status</dt>
        <dd data-landing-status={site.status}>
          {STATUS[site.status]}
          {site.status_note && <small className={styles.note}>{site.status_note}</small>}
        </dd>
        {TRAVERSE_SITES.includes(site.id) && <Driven site={site.id} load={load} />}
      </dl>
      {eph && <LocalNight site={site} eph={eph} />}
      <p className={styles.summary}>{site.note}</p>
      {isSafeUrl(site.source.url) && (
        <>
          <h4 id="landing-sources-heading" className={styles.section}>
            Sources
          </h4>
          <ul className={styles.list} aria-labelledby="landing-sources-heading">
            <li>
              <a href={site.source.url} target="_blank" rel="noopener noreferrer">
                {site.source.title}
              </a>
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
