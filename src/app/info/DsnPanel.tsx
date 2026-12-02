import { useEffect, useState } from "react";
import { linksAt, snapshotTdb } from "../../core/dsn/dsn";
import type { DsnDish, DsnFile, DsnLink, DsnSignal } from "../../core/dsn/types";
import { formatLightTime } from "../../core/readouts";
import { loadDsn } from "../assets/dsn";
import { CATALOG_BY_ID } from "../catalog";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-110 (VN-EXT-012): the Deep Space Network panel, shown while the layer is on: the DSN Now snapshot's instant,
// each complex's dishes, what each was tracking with its link rates and round-trip light-time as DSN Now gave them,
// and (VN-EXT-004) a command to any tracked spacecraft the app can follow.

export const DSN_NOW_URL = "https://eyes.nasa.gov/dsn/dsn.html";

export function formatRate(bps: number): string {
  if (bps < 1000) return `${bps} b/s`;
  if (bps < 1e6) return `${Number((bps / 1e3).toPrecision(4))} kb/s`;
  return `${Number((bps / 1e6).toPrecision(4))} Mb/s`;
}

const signal = (dir: "up" | "down", s: DsnSignal | undefined): string | null =>
  s ? `${dir}${s.bps > 0 ? ` ${formatRate(s.bps)}` : ""} (${s.band} band)` : null;

/** "70M", "34MHEF" to "70 m", "34 m". */
const size = (d: DsnDish) => {
  const m = /^(\d+)M/.exec(d.type);
  return m ? `${m[1]} m` : d.type;
};

function Link({ l }: { l: DsnLink }) {
  const parts = [signal("up", l.up), signal("down", l.down)].filter((s) => s !== null).join(", ");
  const followed = CATALOG_BY_ID.get(l.craft)?.type === "spacecraft";
  return (
    <li>
      {l.name}
      {parts ? `: ${parts}` : ": no link active"}
      {l.rtltS !== undefined && `; round trip ${formatLightTime(l.rtltS)}`}
      {followed && (
        <>
          {" "}
          <button
            type="button"
            onClick={() => {
              const st = viewStore.getState();
              st.select(l.craft);
              st.sendCommand(l.craft);
            }}
          >
            Send a command to {l.name}
          </button>
        </>
      )}
    </li>
  );
}

export function DsnPanel({ file }: { file?: DsnFile }) {
  const [f, setF] = useState<DsnFile | null>(file ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (file) return;
    let live = true;
    loadDsn()
      .then((d) => live && setF(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [file]);
  const near = useView((s) => (f ? linksAt(f, s.t) : false));
  if (failed) return <p>The Deep Space Network snapshot could not be loaded.</p>;
  if (!f) return <p>Loading the Deep Space Network snapshot…</p>;
  return (
    <div>
      <p>
        Snapshot of DSN Now at {f.time.slice(0, 16).replace("T", " ")} UTC.{" "}
        {near
          ? "Lines join each complex to the spacecraft its dishes were tracking."
          : "Links are drawn within an hour of it."}{" "}
        <button
          type="button"
          onClick={() => {
            const st = viewStore.getState();
            st.setTime(snapshotTdb(f));
            st.setPaused(true);
          }}
        >
          Go to the snapshot
        </button>
      </p>
      {f.complexes.map((c) => (
        <div key={c.id}>
          <h4 id={`dsn-${c.id}`} className={styles.section}>
            {c.name}
          </h4>
          <ul className={styles.list} aria-labelledby={`dsn-${c.id}`}>
            {f.dishes
              .filter((d) => d.complex === c.id)
              .map((d) =>
                d.links.length === 0 ? (
                  <li key={d.id}>
                    {d.name} ({size(d)}): {d.activity}
                  </li>
                ) : (
                  <li key={d.id}>
                    {d.name} ({size(d)})
                    <ul>
                      {d.links.map((l) => (
                        <Link key={l.code} l={l} />
                      ))}
                    </ul>
                  </li>
                ),
              )}
          </ul>
        </div>
      ))}
      <p className={styles.note}>
        {f.credit} (<a href={DSN_NOW_URL}>DSN Now</a>), fetched {f.retrieved}. Range and light-time are DSN Now&apos;s
        own, to 3 figures.
      </p>
    </div>
  );
}
