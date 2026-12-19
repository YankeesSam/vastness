import { useEffect, useState } from "react";
import {
  attitudeEntry,
  nearestKeyAt,
  type AttitudeIndexFile,
  type AttitudeTrack,
  type PointingEntry,
} from "../../core/attitude/track";
import { rideOffer } from "../../core/camera/boresight";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { loadAttitudeIndex, loadPointing } from "../../scene/spacecraft/tracks";
import { viewStore, useView } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-258 (VN-CAM-007): ride along. For a spacecraft whose camera pointing is public (public/attitude), the camera can
// sit on it and look along an instrument's boresight, the fields of view drawn as frames. Where no image is near the
// time shown the buttons are off and the panel says why.

export interface RideAlongProps {
  craft: number;
  name: string;
  /** The attitude index; defaults to the app's. */
  attitudeIndex?: Promise<AttitudeIndexFile> | undefined;
  /** Loads a pointing track; defaults to the app's. */
  pointing?: (entry: PointingEntry) => Promise<AttitudeTrack>;
}

const q = new Float64Array(4);

export function RideAlong({ craft, name, attitudeIndex, pointing }: RideAlongProps) {
  const [entry, setEntry] = useState<PointingEntry | null>(null);
  const [track, setTrack] = useState<AttitudeTrack | null>(null);
  const [offer, setOffer] = useState<{ offered: boolean; text: string } | null>(null);
  const [wanted, setWanted] = useState(false);
  const ride = useView((s) => s.ride);

  useEffect(() => {
    let live = true;
    setEntry(null);
    setTrack(null);
    setWanted(false);
    (attitudeIndex ?? loadAttitudeIndex())
      .then((i) => {
        const p = attitudeEntry(i, craft)?.pointing ?? null;
        if (live && p) setEntry(p);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [craft, attitudeIndex]);

  // the track (hundreds of kB) only once the time shown is inside an encounter's images
  useEffect(() => {
    if (!entry || !wanted) return;
    let live = true;
    (pointing ?? loadPointing)(entry)
      .then((t) => {
        if (live) setTrack(t);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [entry, wanted, pointing]);

  useEffect(() => {
    if (!entry) return;
    const update = () => {
      const t = viewStore.getState().t;
      const tol = entry.tolerance_s;
      if (entry.spans.some(([a, b]) => t >= a - tol && t <= b + tol)) setWanted(true);
      const k = track ? nearestKeyAt(track, t, Infinity, q) : -1;
      const next = rideOffer(name, entry, t, track ? (k >= 0 ? track.times[k]! : null) : undefined);
      setOffer((prev) => (prev && prev.offered === next.offered && prev.text === next.text ? prev : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [entry, track, name]);

  if (!entry || !offer) return null;
  const riding = ride?.craft === craft ? entry.instruments.find((i) => i.id === ride.instrument) : undefined;
  return (
    <section className={styles.mission} aria-label="Ride along">
      <h4 className={styles.section}>Ride along</h4>
      <p className={styles.note} data-ride-offer={offer.offered ? "yes" : "no"}>
        {offer.text}
      </p>
      {riding ? (
        <p>
          Looking along the {riding.name};{" "}
          {entry.instruments.length > 1
            ? "the fields of view are drawn as frames."
            : "its field of view is drawn as a frame."}{" "}
          <button type="button" onClick={() => viewStore.getState().setRide(null)}>
            Stop riding
          </button>
        </p>
      ) : (
        <p>
          {entry.instruments.map((ins) => (
            <button
              key={ins.id}
              type="button"
              disabled={!offer.offered || !track}
              onClick={() => viewStore.getState().setRide({ craft, instrument: ins.id })}
            >
              Ride along the {ins.name}
            </button>
          ))}
        </p>
      )}
      <small className={styles.note}>{entry.note}</small>
    </section>
  );
}
