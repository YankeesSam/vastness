import { useEffect, useState } from "react";
import epic from "../../../data/epic.json";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { tdbFromIso } from "../../core/spaceweather/cme";
import { nearestIndex } from "../../core/spaceweather/sunimage";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-119 (VN-EXT-017): the full-disc Earth from NASA EPIC (DSCOVR at L1) nearest the simulation time, from the shipped
// sparse series (data/epic.json, public/earth/epic), with its capture time and how far that is from the time shown.

export const EPIC_IMAGES = epic.images.map((i) => ({
  file: `earth/epic/${i.file}`,
  time: i.time,
  t: tdbFromIso(i.time),
}));

const TIMES = Float64Array.from(EPIC_IMAGES, (i) => i.t);

/** The index of the image nearest TDB time t (-1 when none ship). */
export function epicAt(t: number): number {
  return nearestIndex(TIMES, t);
}

/** "2024-05-10 13:05 UTC". */
export function captureText(iso: string): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

/** How far the image is from the time shown, or "" within a day. */
export function gapText(imageT: number, t: number): string {
  const days = Math.abs(imageT - t) / 86400;
  if (days < 1) return "";
  const n =
    days < 1.5
      ? "1 day"
      : days < 60
        ? `${Math.round(days)} days`
        : days < 730
          ? `${Math.round(days / 30.44)} months`
          : `${Math.round(days / 365.25)} years`;
  return `${n} ${imageT < t ? "before" : "after"} the time shown`;
}

export function EpicImage() {
  const [i, setI] = useState(() => epicAt(viewStore.getState().t));
  const [gap, setGap] = useState("");
  useEffect(() => {
    const update = () => {
      const t = viewStore.getState().t;
      const n = epicAt(t);
      setI(n);
      setGap(n < 0 ? "" : gapText(EPIC_IMAGES[n]!.t, t));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
  const img = EPIC_IMAGES[i];
  if (!img) return null;
  return (
    <figure className={styles.epic} data-epic={img.time}>
      <img src={img.file} width={256} height={256} alt={`Earth's sunlit face from DSCOVR, ${captureText(img.time)}`} />
      <figcaption className={styles.note}>
        Earth from NASA EPIC on DSCOVR at L1, <span className={styles.nowrap}>{captureText(img.time)}</span>
        {gap && `, ${gap}`}. Courtesy of the NASA EPIC Team.
      </figcaption>
    </figure>
  );
}
