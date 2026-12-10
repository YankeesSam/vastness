import { useEffect, useRef, useState } from "react";
import { BODIES, type BodyId } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import {
  gravityReach,
  HILL_BODIES,
  hillSigned,
  scanCrossings,
  whereabouts,
  type HillScan,
  type Whereabouts,
} from "../../core/gravity";
import { formatUtc } from "../../core/time/scales";
import { formatDistance, READOUT_INTERVAL_MS, type DistanceUnit } from "../../core/readouts";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-218 (VN-INF-013): gravity's reach at the time shown. For a planet or the Moon, its Hill sphere (where it can hold
// a moon or spacecraft against the Sun's pull, Earth's for the Moon) and its sphere of influence (where mission
// designers patch from the Sun's gravity to the planet's), from its distance to its primary. For other objects,
// whose Hill sphere they are inside and the Lagrange point they are near (src/core/gravity.ts). T-219 (VN-INF-014):
// for a spacecraft, on request, each time its stored track entered or left one of those Hill spheres.

const ALL: readonly BodyId[] = [10, ...HILL_BODIES.map((b) => b.id)];

/** To 3 significant figures: both radii are estimates, not boundaries. */
const round3 = (km: number): number => {
  const p = 10 ** (Math.floor(Math.log10(km)) - 2);
  return Math.round(km / p) * p;
};

type Shown =
  { kind: "reach"; hillKm: number; soiKm: number; primary: string } | { kind: "where"; where: Whereabouts } | null;

function same(a: Shown, b: Shown): boolean {
  if (a === null || b === null || a.kind !== b.kind) return false;
  if (a.kind === "reach" && b.kind === "reach") return round3(a.hillKm) === round3(b.hillKm);
  if (a.kind === "where" && b.kind === "where")
    return (
      a.where.inside === b.where.inside &&
      a.where.lagrange?.point === b.where.lagrange?.point &&
      a.where.lagrange?.pair === b.where.lagrange?.pair &&
      round3(a.where.lagrange?.km ?? 1) === round3(b.where.lagrange?.km ?? 1)
    );
  return false;
}

export interface GravityProps {
  selection: number;
  name: string;
  eph: Ephemeris;
  units: DistanceUnit;
  /** VN-INF-014: offer the Hill sphere crossings (spacecraft). */
  crossings?: boolean;
}

export function Gravity({ selection, name, eph, units, crossings = false }: GravityProps) {
  const [shown, setShown] = useState<Shown>(null);
  useEffect(() => {
    const body = HILL_BODIES.find((b) => b.id === selection);
    const own = new Float64Array(6);
    const states = new Map<BodyId, Float64Array>(ALL.map((id) => [id, new Float64Array(6)]));
    const update = () => {
      const t = viewStore.getState().t;
      let next: Shown = null;
      if (body) {
        const p = states.get(body.primary)!;
        if (eph.state(selection, t, own) === "ok" && eph.state(body.primary, t, p) === "ok") {
          const r = Math.hypot(own[0]! - p[0]!, own[1]! - p[1]!, own[2]! - p[2]!);
          next = { kind: "reach", ...gravityReach(body, r), primary: BODIES[body.primary].name };
        }
      } else if (eph.state(selection, t, own) === "ok") {
        const ok = new Set<BodyId>();
        for (const [id, s] of states) if (eph.state(id, t, s) === "ok") ok.add(id);
        if (ok.has(10))
          next = { kind: "where", where: whereabouts(own, (id) => (ok.has(id) ? states.get(id)! : null)) };
      }
      setShown((prev) => (same(prev, next) ? prev : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection]);

  if (!shown) return null;
  const distance = (km: number) => formatDistance(units === "au" ? km : round3(km), units);
  return (
    <section className={styles.mission} aria-labelledby="gravity-heading" data-gravity={selection}>
      <h4 id="gravity-heading" className={styles.section}>
        Gravity
      </h4>
      {shown.kind === "reach" ? (
        <>
          <dl className={styles.readouts} aria-label={`Gravity of ${name}`}>
            <dt>Hill sphere radius</dt>
            <dd>{distance(shown.hillKm)}</dd>
            <dt>Sphere of influence</dt>
            <dd>{distance(shown.soiKm)}</dd>
          </dl>
          <small className={styles.note}>
            Inside its Hill sphere, r (m / 3M)<sup>1/3</sup>, {name} can hold a moon or spacecraft against the{" "}
            {shown.primary === "Sun" ? "Sun's" : `${shown.primary}'s`} pull (stable orbits stay within about half of
            it). The sphere of influence, r (m / M)<sup>2/5</sup>, is where mission designers switch from the{" "}
            {shown.primary === "Sun" ? "Sun's" : `${shown.primary}'s`} gravity to its own. Both from its distance r from
            the {shown.primary} at the time shown; m and M from the body table.
          </small>
        </>
      ) : (
        <>
          <dl className={styles.readouts} aria-label={`Gravity at ${name}`}>
            <dt>Inside the Hill sphere of</dt>
            <dd>{shown.where.inside === null ? "none (the Sun's domain)" : BODIES[shown.where.inside].name}</dd>
            {shown.where.lagrange && (
              <>
                <dt>Nearest Lagrange point</dt>
                <dd>
                  {shown.where.lagrange.pair} L{shown.where.lagrange.point}, {distance(shown.where.lagrange.km)}
                </dd>
              </>
            )}
          </dl>
          <small className={styles.note}>
            Hill spheres of the planets (about the Sun) and the Moon (about Earth); Lagrange points of Sun-Earth,
            Earth-Moon and Sun-Jupiter (L4 and L5), shown when {name} is nearer the point than to either body of its
            pair.
          </small>
        </>
      )}
      {crossings && <Crossings key={selection} craft={selection} name={name} eph={eph} />}
    </section>
  );
}

/** "2016-07-05 02:47 UTC" */
const minute = (t: number): string => `${formatUtc(t, 0).slice(0, 16).replace("T", " ")} UTC`;

const possessive = (id: BodyId): string => (id === 301 ? "the Moon's" : `${BODIES[id].name}'s`);

/** VN-INF-014: the craft's Hill sphere crossings over its stored track, scanned on request. */
function Crossings({ craft, name, eph }: { craft: number; name: string; eph: Ephemeris }) {
  const [state, setState] = useState<{ progress: number } | HillScan | "none" | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const run = async () => {
    const cov = eph.coverage(craft);
    if (!cov) {
      setState("none");
      return;
    }
    setState({ progress: 0 });
    const ids = [craft, ...ALL];
    const own = new Float64Array(6);
    const states = new Map<BodyId, Float64Array>(ALL.map((id) => [id, new Float64Array(6)]));
    const ok = new Set<BodyId>();
    const sample = async (t: number) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        let loading = eph.state(craft, t, own) === "loading";
        ok.clear();
        for (const [id, s] of states) {
          const st = eph.state(id, t, s);
          if (st === "ok") ok.add(id);
          else if (st === "loading") loading = true;
        }
        if (!loading) break;
        await eph.load(t, ids);
      }
      if (eph.state(craft, t, own) !== "ok") return null;
      return hillSigned(own, (id) => (ok.has(id) ? states.get(id)! : null));
    };
    try {
      const scan = await scanCrossings(sample, cov.start, cov.end, async (progress) => {
        if (!live.current) throw new Error("cancelled");
        setState({ progress });
        await new Promise((r) => setTimeout(r, 0));
      });
      if (live.current) setState(scan);
    } catch (err) {
      if (live.current) {
        console.error("Hill sphere crossings:", err);
        setState("none");
      }
    }
  };

  if (state === null)
    return (
      <p>
        <button type="button" onClick={() => void run()}>
          Find Hill sphere crossings
        </button>
      </p>
    );
  if (state === "none") return <p data-muted>No stored track to search for {name}.</p>;
  if ("progress" in state)
    return (
      <p role="status" data-muted>
        Searching {name}&apos;s track… {Math.round(100 * state.progress)} %
      </p>
    );
  return (
    <>
      <h5 id="crossings-heading" className={styles.section}>
        Hill sphere crossings
      </h5>
      {state.startInside.length > 0 && (
        <p>
          At the start of its stored track: inside {state.startInside.map(possessive).join(" and ")} Hill sphere
          {state.startInside.length > 1 ? "s" : ""}.
        </p>
      )}
      {state.crossings.length > 0 ? (
        <ul className={styles.list} aria-labelledby="crossings-heading">
          {state.crossings.map((c) => (
            <li key={`${c.body}-${c.t}`}>
              <button type="button" onClick={() => viewStore.getState().setTime(c.t)} title="Go to this time">
                {minute(c.t)}
              </button>
              : {c.entering ? "entered" : "left"} {possessive(c.body)} Hill sphere
            </li>
          ))}
        </ul>
      ) : (
        <p data-muted>None over its stored track.</p>
      )}
      <small className={styles.note}>
        Over its stored track, sampled at most a day apart (closer near a sphere) and refined to the minute.
      </small>
    </>
  );
}
