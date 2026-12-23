import { useEffect, useState } from "react";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { GALAXY_CMB_KMS, groundSpeed, SUN_AU_A_YEAR, SUN_CMB_KMS, SUN_GALACTIC } from "../../core/galactic";
import { GALAXY } from "../../core/pathframe";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import { bodyToEcliptic } from "../../core/rotation";
import { cameraPlace, type CameraPlace } from "../scale/readout";
import { useView, viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-290 (VN-SCN-033): the cosmic speedometer in Earth's panel: how fast you go standing still, one motion on top of
// another. The ground's speed is at the latitude under the camera.

const EARTH = 399;
const GALACTIC = Math.hypot(...SUN_GALACTIC);

interface Shown {
  latDeg: number;
  orbit: number;
}

/** The latitude under the camera (0 where it is not known) and Earth's speed around the Sun, km/s. */
export function readSpeeds(eph: Ephemeris, t: number, place: CameraPlace): Shown | null {
  const s = new Float64Array(6);
  if (eph.state(EARTH, t, s) !== "ok") return null;
  let latDeg = 0;
  if (place.ok) {
    const m = new Float64Array(9);
    bodyToEcliptic(EARTH, t, m);
    const d = [0, 1, 2].map((i) => place.sun[i]! - s[i]!);
    const z = (m[2]! * d[0]! + m[5]! * d[1]! + m[8]! * d[2]!) / Math.hypot(d[0]!, d[1]!, d[2]!);
    latDeg = (Math.asin(Math.max(-1, Math.min(1, z))) * 180) / Math.PI;
  }
  return { latDeg: Math.round(latDeg), orbit: Math.hypot(s[3]!, s[4]!, s[5]!) };
}

const latitude = (d: number): string => (d === 0 ? "the equator" : `${Math.abs(d)}° ${d > 0 ? "north" : "south"}`);
const speed = (v: number): string => `${v < 10 ? v.toFixed(2) : v < 100 ? v.toFixed(1) : Math.round(v)} km/s`;

export function Speedometer({ eph, place = cameraPlace }: { eph: Ephemeris; place?: CameraPlace }) {
  const [s, setS] = useState<Shown | null>(() => readSpeeds(eph, viewStore.getState().t, place));
  const inGalaxy = useView((v) => v.pathFrame.centre === GALAXY);
  useEffect(() => {
    const update = () => {
      const next = readSpeeds(eph, viewStore.getState().t, place);
      setS((p) => (p && next && p.latDeg === next.latDeg && speed(p.orbit) === speed(next.orbit) ? p : next));
    };
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [eph, place]);
  if (!s) return null;
  const rows = [
    { id: "spin", label: `Earth's turn at ${latitude(s.latDeg)}`, v: groundSpeed(s.latDeg) },
    { id: "orbit", label: "Earth around the Sun", v: s.orbit },
    { id: "galaxy", label: "The Sun around the Galaxy", v: GALACTIC },
    { id: "cmb", label: "The Galaxy through the universe", v: GALAXY_CMB_KMS },
  ];
  const max = Math.max(...rows.map((r) => r.v));
  const show = () => {
    const v = viewStore.getState();
    v.setPathFrame({ centre: GALAXY, rotating: false });
    v.setLayer("trails", true);
    v.setCamera({ target: 10, distanceKm: 6e9, azimuth: 0.6, elevation: 0.2 });
  };
  return (
    <section className={styles.mission} aria-labelledby="speedometer-heading">
      <h4 id="speedometer-heading" className={styles.section}>
        How fast are you going?
      </h4>
      <ul className={styles.deltav} aria-label="Your speeds, one on top of another">
        {rows.map((r) => (
          <li key={r.id} data-speed={r.id}>
            <span className={styles.deltavLabel}>{r.label}</span>
            <span className={styles.deltavBar} aria-hidden="true">
              <span className={styles.deltavDepart} style={{ width: `${((100 * r.v) / max).toFixed(2)}%` }} />
            </span>
            <span className={styles.deltavValue}>{speed(r.v)}</span>
          </li>
        ))}
      </ul>
      <p className={styles.note}>
        They point different ways, so they do not simply add: against the light left from the Big Bang the Sun moves at{" "}
        {Math.round(SUN_CMB_KMS)} km/s. With the Sun moving, Earth's path is a corkscrew stretched over{" "}
        {Math.round(SUN_AU_A_YEAR)} AU a year, and never comes back to the same place.
      </p>
      {!inGalaxy && (
        <button type="button" onClick={show}>
          Show the planets' corkscrew paths
        </button>
      )}
    </section>
  );
}
