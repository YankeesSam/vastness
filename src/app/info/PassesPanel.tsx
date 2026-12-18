import { useMemo, useState } from "react";
import satellites from "../../../data/satellites.json";
import { compass } from "../../core/sky/skyview";
import { PASS_NORADS, STD_MAG, nextPasses, type Pass, type PassSatellite, type Site } from "../../core/sgp4/passes";
import { fromOmm, initialize, type Omm } from "../../core/sgp4/sgp4";
import { formatUtc, parseUtc, SECONDS_PER_DAY } from "../../core/time/scales";
import { VALID_DAYS } from "../../scene/satellites/satellites";
import styles from "./InfoPanel.module.css";

// T-252 (VN-INF-022): the next passes of the ISS, Tiangong and Hubble over the place the ground view stands at, from
// the shipped GP elements (src/core/sgp4/passes.ts): rise, highest and set times with directions, whether the
// satellite is sunlit while the sky is dark, and a rough magnitude. The place comes from the ground view and stays in
// the tab. Passes are searched only where the elements hold (VN-CAT-007: 14 days either side of their epoch).

/** Days of passes listed. */
export const PASS_DAYS = 3;
/**
 * The search (a tenth of a second or so) restarts when the time shown crosses a 6-hour mark, not every frame; it
 * covers that much more than PASS_DAYS so the list always reaches PASS_DAYS ahead.
 */
const REFRESH_S = 6 * 3600;

export interface ElementsFile {
  satellites: Array<{ norad: number; name: string; omm: Omm & { EPOCH: string } }>;
}

/** Short names for the table. */
const SHORT: Readonly<Record<number, string>> = { 25544: "ISS", 48274: "Tiangong", 20580: "Hubble" };

export function passSatellites(data: ElementsFile = satellites as unknown as ElementsFile): PassSatellite[] {
  return PASS_NORADS.flatMap((n) => {
    const s = data.satellites.find((x) => x.norad === n);
    if (!s) return [];
    return [
      {
        norad: n,
        name: SHORT[n] ?? s.name,
        epoch: parseUtc(s.omm.EPOCH.replace(/Z$/, "")),
        sat: initialize(fromOmm(s.omm)),
        stdMag: STD_MAG[n] ?? null,
      },
    ];
  });
}

const hm = (t: number): string => formatUtc(t, 0).slice(11, 16);
const day = (t: number): string => formatUtc(t, 0).slice(0, 10);
const dir = (az: number): string => compass(az);

function fmtMag(m: number | null): string {
  if (m === null) return "";
  return `${m < 0 ? "−" : ""}${Math.abs(m).toFixed(1)}`;
}

export function PassesPanel({
  place,
  t,
  sats,
  onShow,
}: {
  place: Site;
  /** The time shown, TDB seconds since J2000. */
  t: number;
  sats?: readonly PassSatellite[];
  /** Point the sky at a pass's highest point. */
  onShow?(p: Pass): void;
}) {
  const [onlyVisible, setOnlyVisible] = useState(true);
  const list = useMemo(() => sats ?? passSatellites(), [sats]);
  const from = Math.floor(t / REFRESH_S) * REFRESH_S;
  const { passes, stale } = useMemo(() => {
    const out: Pass[] = [];
    let stale = 0;
    for (const s of list) {
      const half = VALID_DAYS * SECONDS_PER_DAY;
      const a = Math.max(from, s.epoch - half);
      const b = Math.min(from + PASS_DAYS * SECONDS_PER_DAY + REFRESH_S, s.epoch + half);
      if (b <= a) {
        stale++;
        continue;
      }
      out.push(...nextPasses([s], place, a, b));
    }
    out.sort((x, y) => x.rise.t - y.rise.t);
    return { passes: out, stale };
  }, [list, place, from]);
  const end = t + PASS_DAYS * SECONDS_PER_DAY;
  const shown = passes.filter((p) => p.set.t > t && p.rise.t < end && (!onlyVisible || p.visible));

  return (
    <section className={styles.mission} aria-labelledby="passes-heading">
      <h3 id="passes-heading">Satellite passes</h3>
      <p className={styles.note}>
        The ISS, Tiangong and Hubble over the next {PASS_DAYS} days from the time shown, from their orbital elements
        (SGP4). Times UTC.
      </p>
      <label>
        <input type="checkbox" checked={onlyVisible} onChange={(e) => setOnlyVisible(e.target.checked)} /> Only passes
        you can see (sunlit, sky dark)
      </label>
      {stale === list.length ? (
        <p role="note">
          The satellites' orbital elements hold for {VALID_DAYS} days either side of their date; the time shown is
          outside that, so no passes are given.
        </p>
      ) : shown.length === 0 ? (
        <p>{onlyVisible ? "No visible passes in the next days." : "No passes in the next days."}</p>
      ) : (
        <table className={styles.passes} aria-label="Passes">
          <thead>
            <tr>
              <th scope="col">Satellite</th>
              <th scope="col">Rises</th>
              <th scope="col">Highest</th>
              <th scope="col">Sets</th>
              <th scope="col">Seen</th>
              <th scope="col">Mag.</th>
              {onShow && <th scope="col" aria-label="Show" />}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={`${p.norad}-${p.rise.t}`} data-pass={p.norad} data-visible={p.visible ? "1" : "0"}>
                <th scope="row">
                  {p.name}
                  <br />
                  <span className={styles.note}>{day(p.rise.t)}</span>
                </th>
                <td>
                  {hm(p.rise.t)} {dir(p.rise.az)}
                </td>
                <td>
                  {hm(p.max.t)} {p.max.alt.toFixed(0)}° {dir(p.max.az)}
                </td>
                <td>
                  {hm(p.set.t)} {dir(p.set.az)}
                </td>
                <td>
                  {p.visible
                    ? `${hm(p.visible.from.t)}–${hm(p.visible.to.t)}`
                    : p.sunAlt >= -6
                      ? "sky too light"
                      : "in Earth's shadow"}
                </td>
                <td>{p.visible ? fmtMag(p.mag) : ""}</td>
                {onShow && (
                  <td>
                    <button type="button" aria-label={`Show ${p.name} at ${hm(p.max.t)}`} onClick={() => onShow(p)}>
                      Show
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className={styles.note}>
        Magnitudes are rough (a satellite's brightness depends on how it is turned); lower is brighter. Altitudes are
        geometric, without refraction.
      </p>
    </section>
  );
}
