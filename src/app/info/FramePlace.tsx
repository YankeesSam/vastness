import { useEffect, useState } from "react";
import { AU_KM } from "../../core/constants";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { pathPoint, primaryOf, type PathFrame, type StateOf } from "../../core/pathframe";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { CATALOG_BY_ID } from "../catalog";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-227 (VN-INF-017): while the paths are seen from a body (VN-SCN-014), the object's place in that frame at the time
// shown: its distance from the centre and, turning (VN-SCN-015), how far beyond or short of the centre along the line
// from its primary (x), ahead of or behind it along its orbit (y) and north or south of its orbital plane (z).

/** km below 0.1 AU, AU beyond (VN-INF-017). */
export function placeLength(km: number): string {
  const a = Math.abs(km);
  return a < 0.1 * AU_KM ? `${Math.round(a).toLocaleString("en-US")} km` : `${(a / AU_KM).toFixed(3)} AU`;
}

/** The object's frame coordinates, km, or null where a state is missing. */
export function framePlace(eph: Ephemeris, id: number, t: number, frame: PathFrame): Float64Array | null {
  const stateOf: StateOf = (i, tt, out, o) => eph.state(i, tt, out, o) === "ok";
  const p = new Float64Array(3);
  return pathPoint(stateOf, id, t, frame, p) ? p : null;
}

const nameOf = (id: number): string => CATALOG_BY_ID.get(id)?.name ?? String(id);

export function FramePlace({ selection, eph }: { selection: number; eph: Ephemeris }) {
  const frame = useView((s) => s.pathFrame);
  const [p, setP] = useState<Float64Array | null>(null);
  useEffect(() => {
    if (frame.centre === null || frame.centre === selection) {
      setP(null);
      return;
    }
    const update = () => setP(framePlace(eph, selection, viewStore.getState().t, frame));
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, selection, frame]);
  if (frame.centre === null || frame.centre === selection || !p) return null;
  const centre = nameOf(frame.centre);
  const d = Math.hypot(p[0]!, p[1]!, p[2]!);
  const [x, y, z] = [p[0]!, p[1]!, p[2]!];
  return (
    <section
      className={styles.mission}
      aria-labelledby="frame-place-heading"
      data-frame-place={Math.round(d)}
      data-frame-xyz={frame.rotating ? [x, y, z].map((v) => Math.round(v)).join(",") : undefined}
    >
      <h4 id="frame-place-heading" className={styles.section}>
        Seen from {centre}
      </h4>
      <p className={styles.note}>
        {placeLength(d)} from {centre}
        {frame.rotating
          ? `: ${placeLength(x)} ${x >= 0 ? "beyond" : "short of"} it on the line from the ${nameOf(primaryOf(frame.centre))}, ` +
            `${placeLength(y)} ${y >= 0 ? "ahead of" : "behind"} it along its orbit and ` +
            `${placeLength(z)} ${z >= 0 ? "north" : "south"} of its orbital plane (in the frame turning with it).`
          : "."}
      </p>
    </section>
  );
}
