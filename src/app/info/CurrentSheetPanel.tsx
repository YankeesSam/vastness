import { useEffect, useMemo, useState } from "react";
import wso from "../../../data/wso.json";
import {
  hcsStanding,
  sectorCrossings,
  type Hcs,
  type HcsStanding,
  type SectorCrossing,
} from "../../core/spaceweather/hcs";
import { DEFAULT_WIND_KMS } from "../../core/spaceweather/particles";
import { formatUtc } from "../../core/time/scales";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { loadHcs } from "../assets/hcs";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-288 (VN-SCN-031): the tab of the current sheet layer: what it is, and when Earth passes through it in the solar
// rotation before and after the time shown, each with a jump to it.

const DAY = 86_400;
const WINDOW = 27.3 * DAY;

const day = (t: number): string => formatUtc(t, 0).slice(0, 10);

interface Shown {
  standing: HcsStanding;
  list: SectorCrossing[];
}

/** The time shown, to the day: the list is worked out again only when that changes. */
function useDay(): number {
  const read = () => Math.floor(viewStore.getState().t / DAY) * DAY;
  const [t, setT] = useState(read);
  useEffect(() => {
    const timer = setInterval(() => setT(read()), READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);
  return t;
}

function jump(t: number): void {
  viewStore.getState().setPaused(true);
  viewStore.getState().setTime(t);
}

export function CurrentSheetPanel({ maps: given }: { maps?: Hcs }) {
  const [maps, setMaps] = useState<Hcs | "failed" | null>(given ?? null);
  useEffect(() => {
    if (given) return;
    let live = true;
    loadHcs()
      .then((m) => live && setMaps(m))
      .catch(() => live && setMaps("failed"));
    return () => {
      live = false;
    };
  }, [given]);
  const t = useDay();
  const shown = useMemo<Shown | null>(
    () =>
      maps && maps !== "failed"
        ? { standing: hcsStanding(maps, t), list: sectorCrossings(maps, t - WINDOW, t + WINDOW) }
        : null,
    [maps, t],
  );
  return (
    <div>
      <p className={styles.summary}>
        The Sun's magnetic field points away from it on one side of this sheet (amber) and back to it on the other
        (blue). The solar wind carries the sheet out while the Sun turns under it, which winds it into waves about 6 AU
        long, out to the edge of the Sun's realm. Near the Sun's quiet years it lies almost flat; in its active years it
        stands nearly upright, and folds close to the camera are cut away.
      </p>
      <button
        type="button"
        onClick={() => viewStore.getState().setCamera({ target: 10, distanceKm: 6e9, azimuth: 0.6, elevation: 0.35 })}
      >
        Show it out to Saturn
      </button>{" "}
      <button
        type="button"
        onClick={() =>
          viewStore.getState().setCamera({ target: 10, distanceKm: 4.5e10, azimuth: 0.6, elevation: 0.35 })
        }
      >
        Show all of it
      </button>
      <section className={styles.mission} aria-labelledby="sectors-heading">
        <h4 id="sectors-heading" className={styles.section}>
          Earth's crossings
        </h4>
        {maps === null && <p className={styles.note}>Loading the Sun's magnetic maps…</p>}
        {maps === "failed" && <p className={styles.note}>The Sun's magnetic maps could not be loaded.</p>}
        {shown?.standing === "before" && <p className={styles.note}>The maps begin on {day((maps as Hcs).start)}.</p>}
        {shown?.standing === "repeated" && (
          <p className={styles.note} role="note">
            The maps shipped end on {day((maps as Hcs).end)}. Past that the last whole one is repeated: the sheet's kind
            of shape is right, but not its waves or these dates.
          </p>
        )}
        {shown && shown.standing !== "before" && (
          <>
            {shown.list.length === 0 && (
              <p className={styles.note}>None within a turn of the Sun: Earth stays on one side.</p>
            )}
            <ul className={styles.list} aria-label="Earth's crossings of the current sheet">
              {shown.list.map((c) => (
                <li key={c.t} data-crossing={c.outward ? "out" : "in"}>
                  <button type="button" aria-label={`Go to the crossing of ${day(c.t)}`} onClick={() => jump(c.t)}>
                    {day(c.t)}
                  </button>{" "}
                  then the field points {c.outward ? "away from the Sun" : "toward the Sun"}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={styles.note}>
          Worked out from the maps for a steady wind of {DEFAULT_WIND_KMS} km/s. The real wind blows at 300 to 800 km/s,
          so a crossing can come a few days from these. Maps: {wso.credit}.
        </p>
      </section>
    </div>
  );
}
