import { useEffect, useState } from "react";
import satellites from "../../../data/satellites.json";
import { BODIES } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { asymptoteSpeed, illustrativePeriod, type IllustrativeEdge } from "../../core/ephem/illustrative";
import {
  createReadout,
  formatDistance,
  formatLightTime,
  formatSpeed,
  READOUT_INTERVAL_MS,
  readouts,
  type DistanceUnit,
  type Readout,
} from "../../core/readouts";
import { isMoon } from "../../core/moons";
import { isBlackHole, neighbourById } from "../../core/neighbours";
import { elementsAge } from "../../scene/satellites/satellites";
import { coverageState, reasonText } from "../../scene/spacecraft/coverage";
import { loadAttitudeIndex } from "../../scene/spacecraft/tracks";
import { RideAlong } from "./RideAlong";
import { attitudeCovers, attitudeEntry, type AttitudeIndexFile } from "../../core/attitude/track";
import { parseUtc } from "../../core/time/scales";
import { loadEphemeris } from "../assets/loader";
import { isSafeUrl, type CatalogObject } from "../../core/catalog/schema";
import { CATALOG_BY_ID, launchTdb } from "../catalog";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";
import { SignalControl } from "./SignalControl";
import { InsituPanel, INSITU_CRAFT } from "./InsituPanel";
import { DeltaV } from "./DeltaV";
import { Provenance, type ReadoutKind } from "./Provenance";
import { EpicImage } from "./EpicImage";
import { MissionImages } from "./MissionImages";
import { BodyFacts } from "./BodyFacts";
import { Visits } from "./Visits";
import { Measure } from "./Measure";
import { EarthFromHere } from "./EarthFromHere";
import { Clock } from "./Clock";
import { Gravity } from "./Gravity";
import { CompanionFrameOffer, FramePlace } from "./FramePlace";
import { Speedometer } from "./Speedometer";
import { PROFILE_TYPES, ProfileChart } from "./ProfileChart";
import { SeenFromEarth } from "./SeenFromEarth";
import { StarFacts } from "./StarFacts";
import { LandingFacts } from "./LandingFacts";
import { bodyName, landingById } from "../../core/landings";
import { CRAFT_MODELS } from "../../scene/spacecraft/catalog";

// VN-INF-001, VN-INF-002, VN-INF-004: the info panel for the selected body: name and type, distances from the Sun
// and Earth with light-time, heliocentric speed and speed relative to Earth, at the current simulation time.
// Updated on a 250 ms timer (at most 4 times a second), in the user's distance unit.

const EARTH = 399;

/** VN-CAT-007: each satellite's element epoch, for the panel's age line. */
const ELEMENT_EPOCHS = new Map(
  satellites.satellites.map((s) => [s.id, { epochIso: s.epoch, epoch: parseUtc(s.epoch.replace(/Z$/, "")) }]),
);

export function bodyType(id: number): string {
  const type = CATALOG_BY_ID.get(id)?.type;
  if (type === "neighbour") return isBlackHole(neighbourById(id)!) ? "Black hole with a companion star" : "Star"; // VN-EXT-032
  if (type === "satellite") return "Earth satellite";
  if (type === "hardware") return "Spent hardware"; // VN-CAT-014
  if (type === "landing") return `Landing site on ${bodyName(landingById(id)!.body)}`; // VN-EXT-029
  if (type === "dwarf") return "Dwarf planet";
  if (type === "asteroid") return "Asteroid";
  if (type === "comet") return "Comet";
  if (type === "moon") return "Moon";
  if (id < 0) return "Spacecraft";
  if (id === 10) return "Star";
  if (id > 100 && id % 100 === 99) return "Planet";
  return "Moon";
}

type Shown =
  { status: "ok"; r: Readout } | { status: "loading" } | { status: "none" } | { status: "outside"; reason: string };

function compute(eph: Ephemeris, id: number, t: number, body: Float64Array, earth: Float64Array): Shown {
  // VN-EPH-007: outside a spacecraft's coverage, say why instead of showing numbers.
  if (id < 0 || isMoon(id)) {
    const entry = CATALOG_BY_ID.get(id);
    const cov = eph.has?.(id) ? eph.coverage(id) : null;
    const c = coverageState(t, cov, entry, launchTdb(entry, parseUtc));
    if (!c.drawn) {
      const reason = reasonText(c.reason!, entry?.name ?? `${id}`, cov, entry?.launch);
      // VN-EPH-011: on an illustrative orbit the panel says so, and shows no numbers that would look exact.
      const edge = eph.illustrativeEdge?.(id, t);
      return { status: "outside", reason: edge ? `${reason} ${illustrativeText(edge)}` : reason };
    }
  }
  // VN-EXT-029: a landing site exists from its landing date
  const site = landingById(id);
  if (site && eph.has(id) && t < eph.coverage(id)!.start)
    return { status: "outside", reason: `${site.name} had not landed yet at this time (landed ${site.date}).` };
  // D-007: a catalog object can be without an ephemeris in this build (Cassini, held out); it has no position.
  if (eph.has && !eph.has(id)) return { status: "none" };
  const a = eph.state(id, t, body);
  const b = eph.state(EARTH, t, earth);
  if (a === "ok" && b === "ok") return { status: "ok", r: readouts(body, earth, createReadout()) };
  return a === "loading" || b === "loading" ? { status: "loading" } : { status: "none" };
}

/** VN-EPH-011: the panel's note for an orbiter drawn on its illustrative orbit. */
function illustrativeText(edge: IllustrativeEdge): string {
  // T-241 (VN-CAT-011): an interstellar visitor beyond its span runs out along its hyperbola's asymptote.
  if (!(edge.elements[1] < 1)) {
    return (
      `It is drawn on an illustrative hyperbolic path (asymptote speed ${asymptoteSpeed(edge).toFixed(1)} km/s) ` +
      "from its nearest stored orbital elements, not at its true position."
    );
  }
  const p = illustrativePeriod(edge);
  const h = Math.floor(p / 3600);
  const m = Math.round((p - h * 3600) / 60);
  const period = p >= 2 * 86400 ? `${(p / 86400).toFixed(1)} days` : h > 0 ? `${h} h ${m} min` : `${m} min`;
  return (
    `It is drawn on an illustrative orbit (period ${period}) from its nearest stored orbital elements, ` +
    "not at its true position."
  );
}

/** VN-CAT-007: a satellite's element epoch and its age at the time shown (the element age tells how exact it is). */
function elements(id: number, age: string | null) {
  if (!ELEMENT_EPOCHS.has(id) || age === null) return null;
  return (
    <dl className={styles.readouts} aria-label="Orbital elements">
      <dt>Orbital elements</dt>
      <dd data-elements-age>
        {age}
        <small className={styles.note}>
          Propagated with SGP4 from CelesTrak elements; exact to a few kilometres for low orbits near the epoch, and
          drawn on an illustrative orbit beyond 14 days.
        </small>
      </dd>
    </dl>
  );
}

const STATE_TEXT = { operating: "Operating", ended: "Ended", unclear: "Unclear" } as const;

// VN-INF-003: the mission facts from the catalog. Links open in a new tab with rel="noopener noreferrer"; only
// https URLs are rendered (the catalog checker already insists, this is the second guard).
/** T-106 (VN-EXT-011): which attitude the spacecraft's model is drawn with at t, and why. */
export function attitudeText(index: AttitudeIndexFile | null, id: number, t: number): { text: string; note?: string } {
  const e = index ? attitudeEntry(index, id) : null;
  if (e && attitudeCovers(e, t))
    return {
      text: `Measured, from NASA/JPL NAIF SPICE C-kernels (drawn within ${index!.tolerance_deg}°)`,
      note: e.note,
    };
  if (e) return { text: "Conventional at this date: the C-kernels hold no attitude here" };
  return { text: "Conventional, not measured (no public C-kernel used)" };
}

/** T-141 (VN-CAT-008): which model an Earth satellite is drawn with near the camera. */
export function modelText(o: CatalogObject): string {
  const m = CRAFT_MODELS.get(o.id);
  if (!m) return "Generic satellite model at the published size, panels to the Sun (no public model found)";
  return `${m.note ? `NASA 3D Resources: ${m.note}` : "Its own model from NASA 3D Resources"}, at true size, conventional attitude`;
}

function Mission({ o, attitude }: { o: CatalogObject; attitude: { text: string; note?: string } | null }) {
  return (
    <section className={styles.mission} aria-labelledby="mission-heading">
      <h4 id="mission-heading" className={styles.section}>
        Mission
      </h4>
      <dl className={styles.readouts}>
        {o.launch && (
          <>
            <dt>Launch</dt>
            <dd>{o.launch}</dd>
          </>
        )}
        {o.status && (
          <>
            <dt>Status</dt>
            <dd>
              {STATE_TEXT[o.status.state]} (as of {o.status.as_of})
              {o.status.note && (
                <small className={styles.note} data-status-note>
                  {o.status.note}
                </small>
              )}
            </dd>
          </>
        )}
        {o.agency && (
          <>
            <dt>Agency</dt>
            <dd>{o.agency}</dd>
          </>
        )}
        {o.size && (
          <>
            <dt>Size</dt>
            <dd data-size>
              {o.size.m} m<small className={styles.note}>{o.size.what}</small>
            </dd>
            <dt>Model</dt>
            <dd data-model>{modelText(o)}</dd>
          </>
        )}
        {attitude && (
          <>
            <dt>Attitude</dt>
            <dd data-attitude>
              {attitude.text}
              {attitude.note && <small className={styles.note}>{attitude.note}</small>}
            </dd>
          </>
        )}
      </dl>
      <p className={styles.summary}>{o.summary}</p>
      {o.goals.length > 0 && (
        <>
          <h4 id="goals-heading" className={styles.section}>
            Science goals
          </h4>
          <ul className={styles.list} aria-labelledby="goals-heading">
            {o.goals.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </>
      )}
      <Sources o={o} />
    </section>
  );
}

/** The catalog's source links; only https URLs are rendered. */
function Sources({ o }: { o: CatalogObject }) {
  const links = o.sources.filter((s) => isSafeUrl(s.url));
  if (links.length === 0) return null;
  return (
    <>
      <h4 id="sources-heading" className={styles.section}>
        Sources
      </h4>
      <ul className={styles.list} aria-labelledby="sources-heading">
        {links.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              {s.title}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}

/** VN-INF-006 (D-034): the catalog types that are natural bodies. */
export const NATURAL = new Set(["star", "planet", "moon", "dwarf", "asteroid", "comet"]);

/** T-218: the objects the Gravity section is shown for. */
const GRAVITY_TYPES = new Set(["planet", "moon", "dwarf", "asteroid", "comet", "spacecraft", "satellite"]);

/** VN-INF-006: a natural body's catalog summary and its sources. */
function About({ o }: { o: CatalogObject }) {
  return (
    <section className={styles.mission} aria-label={`About ${o.name}`} data-about={o.id}>
      <h4 className={styles.section}>About</h4>
      <p className={styles.summary}>{o.summary}</p>
      <Sources o={o} />
    </section>
  );
}

export interface InfoPanelProps {
  selection: number | null;
  units: DistanceUnit;
  onUnits(units: DistanceUnit): void;
  /** The ephemeris; defaults to the app's (tests pass their own). */
  ephemeris?: Promise<Ephemeris>;
  /** The attitude index (public/attitude); defaults to the app's. */
  attitudeIndex?: Promise<AttitudeIndexFile>;
  /** Shows the object's name as a heading; the inspector (T-151) names it in its own header instead. */
  named?: boolean;
}

export function InfoPanel({ selection, units, onUnits, ephemeris, attitudeIndex, named = true }: InfoPanelProps) {
  const [eph, setEph] = useState<Ephemeris | null>(null);
  const [attIndex, setAttIndex] = useState<AttitudeIndexFile | null>(null);
  const [attitude, setAttitude] = useState<{ text: string; note?: string } | null>(null);
  const [shown, setShown] = useState<Shown>({ status: "loading" });
  const [age, setAge] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (ephemeris ?? loadEphemeris())
      .then((e) => {
        if (live) setEph(e);
      })
      .catch(() => {
        if (live) setShown({ status: "none" });
      });
    return () => {
      live = false;
    };
  }, [ephemeris]);

  useEffect(() => {
    let live = true;
    (attitudeIndex ?? loadAttitudeIndex())
      .then((i) => {
        if (live) setAttIndex(i);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [attitudeIndex]);

  useEffect(() => {
    if (selection === null || CATALOG_BY_ID.get(selection)?.type !== "spacecraft") {
      setAttitude(null);
      return;
    }
    const update = () => {
      const next = attitudeText(attIndex, selection, viewStore.getState().t);
      setAttitude((prev) => (prev && prev.text === next.text && prev.note === next.note ? prev : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [attIndex, selection]);

  useEffect(() => {
    if (!eph || selection === null) return;
    const body = new Float64Array(6);
    const earth = new Float64Array(6);
    const elements = ELEMENT_EPOCHS.get(selection);
    const update = () => {
      const t = viewStore.getState().t;
      setShown(compute(eph, selection, t, body, earth));
      setAge(elements ? elementsAge(elements, t) : null);
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection]);

  const lighttime = useView((s) => s.layers.lighttime);
  const name = selection === null ? undefined : (CATALOG_BY_ID.get(selection)?.name ?? BODIES[selection as 10]?.name);
  if (selection === null || name === undefined) {
    return <p data-muted>Select an object to see its details.</p>;
  }
  const isEarth = selection === EARTH;
  const isSun = selection === 10;
  const apparent = lighttime && !isEarth; // VN-SCN-012
  const entry = CATALOG_BY_ID.get(selection);
  const star = neighbourById(selection); // VN-EXT-032
  if (star) {
    return (
      <div>
        {named && <h3 className={styles.name}>{name}</h3>}
        <p className={styles.type}>{bodyType(selection)}</p>
        <StarFacts star={star} />
      </div>
    );
  }
  // T-277 (VN-INF-023): each number opens its source
  const source = (kind: ReadoutKind, label: string, value: string) => (
    <Provenance key={`${kind}-${selection}`} kind={kind} label={label} value={value} selection={selection} />
  );
  return (
    <div>
      {named && <h3 className={styles.name}>{name}</h3>}
      <p className={styles.type}>{bodyType(selection)}</p>
      {shown.status === "ok" ? (
        <dl className={styles.readouts} aria-label="Read-outs">
          {/* T-155: rows that cannot apply (the Sun from the Sun, Earth from Earth) are left out */}
          {!isSun && (
            <>
              <dt>Distance from the Sun</dt>
              <dd>{source("sunDistance", "Distance from the Sun", formatDistance(shown.r.sunKm, units))}</dd>
            </>
          )}
          {!isEarth && (
            <>
              <dt>Distance from Earth</dt>
              <dd>{source("earthDistance", "Distance from Earth", formatDistance(shown.r.earthKm, units))}</dd>
              <dt>Light-time from Earth</dt>
              <dd>
                {source("lightTime", "Light-time from Earth", formatLightTime(shown.r.lightTimeS))}
                <small className={styles.note}>
                  A signal sent from Earth now reaches {name} after this long, and what we see of {name} left it this
                  long ago; a command needs that long to arrive.
                </small>
              </dd>
            </>
          )}
          {!isSun && (
            <>
              <dt>Speed around the Sun</dt>
              <dd>{source("sunSpeed", "Speed around the Sun", formatSpeed(shown.r.helioSpeedKmS, units))}</dd>
            </>
          )}
          {!isEarth && (
            <>
              <dt>Speed relative to Earth</dt>
              <dd>{source("earthSpeed", "Speed relative to Earth", formatSpeed(shown.r.earthSpeedKmS, units))}</dd>
            </>
          )}
        </dl>
      ) : (
        <p data-testid="no-position">
          {shown.status === "loading"
            ? "Loading positions…"
            : shown.status === "outside"
              ? shown.reason
              : "No position at this time."}
        </p>
      )}
      {isEarth && <EpicImage />}
      {/* T-290 (VN-SCN-033) */}
      {isEarth && eph && shown.status === "ok" && <Speedometer eph={eph} />}
      {eph && shown.status === "ok" && (
        <Measure key={`measure-${selection}`} selection={selection} eph={eph} units={units} />
      )}
      {/* T-214 (VN-INF-011): not for Earth, the Sun (no angle from itself) or Earth satellites (too close) */}
      {eph && shown.status === "ok" && apparent && <SeenFromEarth selection={selection} name={name} eph={eph} />}
      {/* T-227 (VN-INF-017): its place in the frame the paths are seen from */}
      {eph && shown.status === "ok" && !isSun && <FramePlace selection={selection} eph={eph} />}
      <CompanionFrameOffer selection={selection} />
      {eph && shown.status === "ok" && !isEarth && !isSun && entry?.type !== "satellite" && (
        <EarthFromHere selection={selection} name={name} eph={eph} />
      )}
      {/* T-218 (VN-INF-013): planets, moons, small bodies and spacecraft; not the Sun, stars or landing sites */}
      {eph && shown.status === "ok" && entry && GRAVITY_TYPES.has(entry.type) && (
        <Gravity
          key={`gravity-${selection}`}
          selection={selection}
          name={name}
          eph={eph}
          units={units}
          crossings={entry.type === "spacecraft"}
        />
      )}
      {/* T-282 (VN-INF-024) */}
      {entry?.type === "spacecraft" && eph && shown.status === "ok" && (
        <Clock key={`clock-${selection}`} craft={selection} name={name} eph={eph} />
      )}
      {/* T-229 (VN-INF-018): speed and distance over the stored span, on request */}
      {eph && shown.status === "ok" && entry && PROFILE_TYPES.has(entry.type) && (
        <ProfileChart
          key={`profile-${selection}`}
          selection={selection}
          name={name}
          eph={eph}
          units={units}
          spacecraft={entry.type === "spacecraft"}
        />
      )}
      {elements(selection, age)}
      {entry?.type === "spacecraft" && eph && shown.status === "ok" && (
        <SignalControl craft={selection} name={name} eph={eph} />
      )}
      {/* T-258 (VN-CAM-007) */}
      {entry?.type === "spacecraft" && <RideAlong craft={selection} name={name} attitudeIndex={attitudeIndex} />}
      {/* T-211 (VN-EXT-021 rev T): natural bodies have their probe photos too; T-262 (VN-EXT-036): satellites, hardware */}
      {(entry?.type === "spacecraft" ||
        entry?.type === "satellite" ||
        entry?.type === "hardware" ||
        entry?.type === "landing" ||
        (entry && NATURAL.has(entry.type))) && <MissionImages key={selection} craft={selection} />}
      {INSITU_CRAFT.has(selection) && <InsituPanel craft={selection} />}
      {entry?.type === "landing" && <LandingFacts site={landingById(selection)!} eph={eph} />}
      {(entry?.type === "spacecraft" || entry?.type === "satellite" || entry?.type === "hardware") && (
        <Mission o={entry} attitude={attitude} />
      )}
      {entry && NATURAL.has(entry.type) && <About o={entry} />}
      {entry && NATURAL.has(entry.type) && <BodyFacts id={selection} name={name} />}
      {entry && NATURAL.has(entry.type) && <Visits o={entry} />}
      {/* T-292 (VN-INF-025) */}
      {isSun && <DeltaV />}
      <label className={styles.units}>
        Units{" "}
        <select aria-label="Distance units" value={units} onChange={(e) => onUnits(e.target.value as DistanceUnit)}>
          <option value="km">km</option>
          <option value="au">AU</option>
          <option value="mi">miles</option>
        </select>
      </label>
    </div>
  );
}
