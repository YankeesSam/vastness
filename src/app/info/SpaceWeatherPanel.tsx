import { useEffect, useState } from "react";
import { AU_KM } from "../../core/constants";
import { isSafeUrl } from "../../core/catalog/schema";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { speedClass } from "../../core/spaceweather/cme";
import { DEFAULT_WIND_KMS } from "../../core/spaceweather/particles";
import {
  arrivalsNear,
  cmesInFlight,
  flaresLit,
  kpAt,
  stormAt,
  windAt,
  type Arrival,
  type SpaceWeather,
  type StormCme,
} from "../../core/spaceweather/model";
import type { Flare, SolarWindHour } from "../../core/spaceweather/types";
import { formatUtc } from "../../core/time/scales";
import { ensureSpaceWeather, spaceWeatherCache } from "../assets/spaceweather";
import { useView, viewStore } from "../store/view";
import { MIN_PX, SUN_IMAGES, SUN_VISIBLE, sunImageAt, sunViewUsed, visibleSrsAt } from "../../scene/sun/SunImage";
import { HMI_NEAR_DAYS } from "../../core/spaceweather/srs";
import { onSrsLoaded, SRS_CREDIT, SRS_SPAN, srsDayAt } from "../assets/srs";
import type { SrsRegion } from "../../core/spaceweather/types";

const SUN_IMAGE_COUNT = SUN_IMAGES.length;
// T-145 (VN-EXT-033): what each Sun view shows
const SUN_VIEW_TEXT = {
  euv: "SDO/AIA 171 Å (extreme ultraviolet: the corona's loops)",
  visible: "SDO/HMI continuum (visible light: the photosphere and its sunspots)",
} as const;
import { SolarCycleChart } from "./SolarCycleChart";
import styles from "./InfoPanel.module.css";

// T-101, T-102 (VN-EXT-005..007): the space weather panel, shown while the layer is on: the CMEs in flight with
// every value and its source (DONKI direction, half-angle, speed; CDAW mass and energy, or that they are unknown or
// poor), flares lit, predicted and measured arrivals with Kp, the storm under way, and the L1 solar wind where SWPC's
// measurements cover the time. Updated at most 4 times a second like the info panel.

interface Now {
  t: number;
  cmes: Array<{ c: StormCme; rAu: number }>;
  flares: Flare[];
  arrivals: Arrival[];
  storm: { id: string; kp: number } | null;
  kp: { iso: string; kp: number } | null;
  wind: SolarWindHour | null;
}

function snapshot(sw: SpaceWeather, t: number): Now {
  const storm = stormAt(sw, t);
  return {
    t,
    cmes: cmesInFlight(sw, t).map((f) => ({ c: sw.cmes[f.index]!, rAu: f.rKm / AU_KM })),
    flares: flaresLit(sw, t),
    arrivals: arrivalsNear(sw, t),
    storm: storm && { id: storm.storm.id, kp: storm.kp },
    kp: kpAt(sw, t),
    wind: windAt(sw, t),
  };
}

const sci = (v: number, unit: string) => {
  const [m, e] = v.toExponential(1).split("e");
  return `${m} × 10^${Number(e)} ${unit}`;
};
const minute = (iso: string) => iso.replace("T", " ").replace("Z", " UTC");
const link = (href: string, text: string) =>
  isSafeUrl(href) ? (
    <a href={href} target="_blank" rel="noreferrer">
      {text}
    </a>
  ) : null;

function CmeItem({ c, rAu }: { c: StormCme; rAu: number }) {
  const cls = speedClass(c.speed, c.type);
  const m = c.cdaw;
  return (
    <li data-testid="cme">
      <strong>CME {minute(c.start)}</strong> {link(c.link, "DONKI")}
      <br />
      {c.speed} km/s (class {cls.name}), half-angle {c.halfAngle}°, toward latitude {c.lat}°, longitude {c.lon}°
      {c.source ? ` from ${c.source}` : ""}; front at {rAu.toFixed(2)} AU
      <br />
      {m && m.mass !== null ? (
        <>
          Mass {sci(m.mass, "g")}
          {m.energy !== null ? `, kinetic energy ${sci(m.energy, "erg")}` : ""} (CDAW, LASCO CME at{" "}
          {m.cdaw.slice(11, 19)}){m.poor ? "; the catalog marks this measurement uncertain or the event poor" : ""}
        </>
      ) : (
        <span data-testid="mass-unknown">
          Mass unknown ({m ? "the CDAW catalog has no mass for it" : "no CDAW catalog match"}); drawn at a default
          density
        </span>
      )}
      {c.enlil?.earthArrival && (
        <>
          <br />
          WSA-Enlil: arrival at Earth {minute(c.enlil.earthArrival)}
          {c.enlil.earthGlancing ? " (glancing blow)" : ""}
          {c.enlil.kp90 !== null ? `, Kp ${c.enlil.kp90} to ${c.enlil.kp180 ?? "?"}` : ""}
        </>
      )}
    </li>
  );
}

function Wind({ w }: { w: SolarWindHour }) {
  const v = (x: number | null, unit: string, digits = 1) => (x === null ? "—" : `${x.toFixed(digits)} ${unit}`);
  return (
    <dl className={styles.readouts} aria-label="Solar wind at L1">
      <dt>Speed</dt>
      <dd>{v(w.speed, "km/s", 0)}</dd>
      <dt>Proton density</dt>
      <dd>{v(w.density, "/cm³")}</dd>
      <dt>IMF Bz (GSM)</dt>
      <dd>{v(w.bz, "nT")}</dd>
      <dt>IMF total field</dt>
      <dd>{v(w.bt, "nT")}</dd>
      <dd className={styles.note}>
        Hourly mean from {minute(w.t)} ({w.minutes} minutes), {w.source}, NOAA SWPC
      </dd>
    </dl>
  );
}

export function SpaceWeatherPanel() {
  const [sw, setSw] = useState<SpaceWeather | null>(spaceWeatherCache.current);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState<Now | null>(null);
  useEffect(() => {
    if (sw) return;
    let live = true;
    ensureSpaceWeather()
      .then((d) => live && setSw(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [sw]);
  useEffect(() => {
    if (!sw) return;
    const update = () => setNow(snapshot(sw, viewStore.getState().t));
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sw]);

  if (failed) return <p>The space weather data could not be loaded.</p>;
  if (!sw || !now) return <p>Loading space weather…</p>;
  return (
    <div data-testid="space-weather">
      <p className={styles.type}>At {formatUtc(now.t, 0)}</p>
      {now.storm ? (
        <p data-testid="storm">
          Geomagnetic storm under way: Kp {now.storm.kp} observed (DONKI {now.storm.id.slice(0, 10)})
        </p>
      ) : now.kp ? (
        <p>
          Planetary Kp {now.kp.kp} ({minute(now.kp.iso)}, NOAA SWPC)
        </p>
      ) : null}
      <SunspotNumber t={now.t} />
      {/* T-230 (VN-INF-019) */}
      <SolarCycleChart storms={sw.storms} />
      <h3 className={styles.name}>CMEs in flight ({now.cmes.length})</h3>
      {now.cmes.length === 0 ? (
        <p className={styles.note}>None within 2 AU of the Sun at this time.</p>
      ) : (
        <ul>
          {now.cmes.map((x) => (
            <CmeItem key={x.c.id} c={x.c} rAu={x.rAu} />
          ))}
        </ul>
      )}
      {now.flares.length > 0 && (
        <>
          <h3 className={styles.name}>Flares</h3>
          <ul>
            {now.flares.map((f) => (
              <li key={f.id}>
                Began {minute(f.begin)}
                {f.source ? ` at ${f.source}` : ""},{" "}
                {f.class ? `class ${f.class}` : "no GOES class matched (default brightness)"}
              </li>
            ))}
          </ul>
        </>
      )}
      {now.arrivals.length > 0 && (
        <>
          <h3 className={styles.name}>Arrivals within 12 hours</h3>
          <ul data-testid="arrivals">
            {now.arrivals.map((a) => (
              <li key={`${a.kind}-${a.location}-${a.iso}-${a.cme}`}>
                {a.kind === "measured" ? "Shock measured" : "Predicted (WSA-Enlil)"} at {a.location}, {minute(a.iso)}
                {a.glancing ? ", glancing" : ""}
                {a.kp ? `, Kp ${a.kp}` : ""}
              </li>
            ))}
          </ul>
        </>
      )}
      <SunImageNote t={now.t} />
      <h3 className={styles.name}>Solar wind at L1</h3>
      {now.wind ? (
        <Wind w={now.wind} />
      ) : (
        <p className={styles.note} data-testid="no-wind">
          No measurement at this time: the build holds NOAA SWPC's measurements from{" "}
          {sw.windSpan.start ? `${minute(sw.windSpan.start)} to ${minute(sw.windSpan.end!)}` : "no span"} only. The wind
          in the view streams out at a typical {DEFAULT_WIND_KMS} km/s instead.
        </p>
      )}
      <details>
        <summary>Sources</summary>
        <ul className={styles.note}>
          {sw.credits.map((c) => (
            <li key={c}>{c}</li>
          ))}
          <li>{SRS_CREDIT}</li>
          <li>
            Retrieved: DONKI {sw.retrieved.donki}
            {sw.retrieved.cdaw ? `, CDAW ${sw.retrieved.cdaw}` : ""}
            {sw.retrieved.swpc ? `, SWPC ${sw.retrieved.swpc}` : ""}
          </li>
          <li>Analysis kept: {sw.rules.analysis}.</li>
          {sw.rules.cdaw && <li>CDAW match: {sw.rules.cdaw}.</li>}
          {sw.flareNote && <li>{sw.flareNote}.</li>}
          <li>
            Shells move at their DONKI speed from 21.5 solar radii (the cone model); real CMEs slow or speed up on the
            way, so the drawn front can lead or lag the measured arrival.
          </li>
        </ul>
      </details>
    </div>
  );
}

/** Re-renders when a year of region summaries has loaded. */
function useSrsLoaded(): void {
  const [, bump] = useState(0);
  useEffect(() => onSrsLoaded(() => bump((n) => n + 1)), []);
}

// T-162 (VN-EXT-033): the SESC daily sunspot number of the day shown, with its source and date
function SunspotNumber({ t }: { t: number }) {
  useSrsLoaded();
  const day = srsDayAt(t);
  return day && day.ssn !== null ? (
    <p data-testid="sunspot-number">
      Sunspot number {day.ssn} on {day.date} (SESC daily sunspot number, NOAA SWPC)
    </p>
  ) : (
    <p className={styles.note} data-testid="sunspot-number">
      No daily sunspot number for this date in the build (NOAA SWPC, {SRS_SPAN.from} to {SRS_SPAN.to}).
    </p>
  );
}

const place = (r: SrsRegion) =>
  `${r[1] < 0 ? "S" : "N"}${String(Math.abs(r[1])).padStart(2, "0")}${r[2] < 0 ? "E" : "W"}${String(Math.abs(r[2])).padStart(2, "0")}`;

function SunImageNote({ t }: { t: number }) {
  useSrsLoaded();
  const view = sunViewUsed(useView((s) => s.sunView));
  const img = sunImageAt(t, view);
  const srs = visibleSrsAt(t, view);
  if (!img) return null;
  return (
    <>
      {SUN_VISIBLE.length > 0 && (
        <fieldset className={`${styles.note} ${styles.sunView}`} data-testid="sun-view">
          <legend>Sun image</legend>
          {(["euv", "visible"] as const).map((v) => (
            <label key={v}>
              <input
                type="radio"
                name="sun-view"
                checked={view === v}
                onChange={() => viewStore.getState().setSunView(v)}
              />{" "}
              {v === "euv" ? "Extreme ultraviolet" : "Visible light"}
            </label>
          ))}
        </fieldset>
      )}
      {srs ? (
        <div className={styles.note} data-testid="sun-image">
          <p>
            The Sun up close, drawn from NOAA SWPC&apos;s solar region summary for {srs.day.date} 00:00 UTC on a
            limb-darkened disc: no SDO/HMI image lies within {HMI_NEAR_DAYS} days of this time (the nearest is of{" "}
            {img.imageDate.replace("T", " ").replace("Z", " UTC")}). Each region&apos;s place, area and number of spots
            are the report&apos;s; how its spots are arranged within it is illustrative.
          </p>
          {srs.day.regions!.length === 0 ? (
            <p>No regions with sunspots that day.</p>
          ) : (
            <ul data-testid="srs-regions">
              {srs.day.regions!.map((r) => (
                <li key={r[0]}>
                  Region {String(r[0]).padStart(4, "0")} at {place(r)}: {r[3]} millionths of the hemisphere, {r[5]}{" "}
                  {r[5] === 1 ? "spot" : "spots"} over {r[4]}° of longitude
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className={styles.note} data-testid="sun-image">
          The Sun up close: {SUN_VIEW_TEXT[view]} image of {img.imageDate.replace("T", " ").replace("Z", " UTC")} (the
          nearest of {SUN_IMAGE_COUNT} in the build), on the hemisphere that faced SDO then
          {img.stereo
            ? `; the far side from STEREO-A and STEREO-B (EUVI 171, drawn in the SDO image's colours), ${Math.round(Math.abs(img.stereo[0]!.observerLon))}° ahead of and ${Math.round(Math.abs(img.stereo[1]!.observerLon))}° behind Earth, at the same moment`
            : img.back
              ? `; the far side from the image of ${img.back.imageDate.replace("T", " ").replace("Z", " UTC")}, half a rotation away`
              : ""}
          , shown once the Sun is drawn larger than {MIN_PX} px.
        </p>
      )}
    </>
  );
}
