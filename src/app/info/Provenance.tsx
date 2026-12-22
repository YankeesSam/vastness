import { useEffect, useState } from "react";
import {
  chunkProvenance,
  horizonsQuery,
  readoutObjects,
  tdbDate,
  type ProvenanceFile,
  type RefreshFile,
} from "../../core/ephem/provenance";
import { landingById } from "../../core/landings";
import { loadAsset } from "../assets/loader";
import { CATALOG_BY_ID } from "../catalog";
import { viewStore } from "../store/view";
import { Popover } from "../ui/Popover";
import styles from "./InfoPanel.module.css";

// VN-INF-023 (T-277): a read-out is a button; choosing it shows where the number comes from: per ephemeris it is made
// of, the Horizons query and retrieval date, the fit error of the stored file at the time shown, and how far the last
// refresh moved the position. The two files load when the first one is opened.

export interface ProvenanceData {
  file: ProvenanceFile;
  refresh: RefreshFile;
}

let data: Promise<ProvenanceData> | null = null;

function loadProvenance(): Promise<ProvenanceData> {
  const json = async (path: string): Promise<unknown> =>
    JSON.parse(new TextDecoder().decode(await loadAsset(path))) as unknown;
  if (!data) {
    data = Promise.all([json("ephem/provenance.json"), json("ephem/refresh.json")]).then(([file, refresh]) => ({
      file: file as ProvenanceFile,
      refresh: refresh as RefreshFile,
    }));
    data.catch(() => (data = null)); // offline: the next opening asks again
  }
  return data;
}

export type ReadoutKind = "sunDistance" | "earthDistance" | "lightTime" | "sunSpeed" | "earthSpeed";

const HOW: Record<ReadoutKind, string> = {
  sunDistance: "The length of the line from the Sun's centre to the stored position at the time shown.",
  earthDistance: "The length of the line from Earth's centre to the stored position at the time shown.",
  lightTime: "The distance from Earth divided by the speed of light, 299,792.458 km/s.",
  sunSpeed: "The rate of change of the stored position relative to the Sun.",
  earthSpeed: "The rate of change of the stored position relative to Earth.",
};

const km = (x: number): string =>
  x.toLocaleString("en-US", { maximumFractionDigits: x < 1 ? 3 : x < 100 ? 1 : 0, useGrouping: true });

/** The body that an object without a Horizons ephemeris of its own is placed about. */
function parentOf(id: number): number | undefined {
  return landingById(id)?.body ?? (CATALOG_BY_ID.get(id)?.type === "satellite" ? 399 : undefined);
}

/** One object's source: its Horizons facts, or what else places it. */
function Source({ id, t, data: { file, refresh } }: { id: number; t: number; data: ProvenanceData }) {
  const o = file.objects[String(id)];
  const name = CATALOG_BY_ID.get(id)?.name ?? o?.name ?? String(id);
  if (!o) {
    return (
      <section aria-label={`Source of ${name}`}>
        <h5 className={styles.sourceName}>{name}</h5>
        <p className={styles.note}>
          {landingById(id)
            ? "Not from Horizons: the site's published coordinates, turned with the body's rotation model."
            : "Not from Horizons: CelesTrak orbital elements propagated with SGP4 (their age is given below)."}
        </p>
      </section>
    );
  }
  const c = chunkProvenance(o, t);
  const moved = refresh.objects.find((r) => r.id === id);
  return (
    <section aria-label={`Source of ${name}`}>
      <h5 className={styles.sourceName}>{name}</h5>
      <dl className={styles.sourceFacts}>
        <dt>Source</dt>
        <dd>JPL Horizons, solution {o.source}</dd>
        <dt>Retrieved</dt>
        <dd>{o.retrieved}</dd>
        {c && (
          <>
            <dt>Fit error</dt>
            <dd>
              at most {km(c.km)} km from {tdbDate(c.start)} to {tdbDate(c.end)} (limit {km(o.tolerance_km)} km)
            </dd>
          </>
        )}
        <dt>Last refresh</dt>
        <dd>
          {!moved
            ? "none since it was retrieved"
            : moved.max_km === null || moved.epoch === null
              ? `${moved.retrieved}: nothing to compare with`
              : `${moved.retrieved}: moved the position by at most ${km(moved.max_km)} km (at ${tdbDate(moved.epoch)})`}
        </dd>
        {c && (
          <>
            <dt>Horizons query</dt>
            <dd>
              <code>{horizonsQuery(file, o, c)}</code>
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

function Sources({
  kind,
  selection,
  load,
}: {
  kind: ReadoutKind;
  selection: number;
  load: () => Promise<ProvenanceData>;
}) {
  const [state, setState] = useState<ProvenanceData | "loading" | "failed">("loading");
  useEffect(() => {
    let live = true;
    load().then(
      (d) => live && setState(d),
      () => live && setState("failed"),
    );
    return () => {
      live = false;
    };
  }, [load]);
  // The panel renders again with each read-out update, so this follows the clock with the number it explains.
  const t = viewStore.getState().t;
  const from = kind === "sunDistance" || kind === "sunSpeed" ? "sun" : "earth";
  return (
    <>
      <p className={styles.sourceHow}>{HOW[kind]}</p>
      {state === "loading" ? (
        <p className={styles.note}>Loading the source…</p>
      ) : state === "failed" ? (
        <p className={styles.note}>The source record could not be loaded.</p>
      ) : (
        readoutObjects(state.file, selection, t, from, parentOf(selection)).map((id) => (
          <Source key={id} id={id} t={t} data={state} />
        ))
      )}
    </>
  );
}

/** A read-out's value as a button that opens its source. */
export function Provenance({
  kind,
  label,
  value,
  selection,
  load = loadProvenance,
}: {
  kind: ReadoutKind;
  /** The read-out's label, for the dialog's name. */
  label: string;
  value: string;
  selection: number;
  /** Loads the two files; defaults to the app's (tests pass their own). */
  load?: () => Promise<ProvenanceData>;
}) {
  return (
    <Popover
      label={`Source of ${label}`}
      button={value}
      buttonLabel={`${value}, show the source`}
      buttonClassName={styles.sourceButton}
      className={styles.source}
    >
      <Sources kind={kind} selection={selection} load={load} />
    </Popover>
  );
}
