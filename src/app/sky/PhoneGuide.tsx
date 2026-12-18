import { useEffect, useRef, useState } from "react";
import type { Observer } from "../../core/sky/localsky";
import { arrowTo, calibrationOffset, deviceLook, wrap180, type Orientation } from "../../core/sky/orient";
import type { Look } from "../../core/sky/skyview";
import { declinationDeg } from "../../core/sky/wmm";
import styles from "./GroundView.module.css";

// T-251 (VN-UI-007): the phone sky guide. With the user's permission from a tap (iOS asks through
// DeviceOrientationEvent.requestPermission), the ground view follows the phone: where its back camera points is where
// the view looks. Phones give a magnetic heading; the NOAA World Magnetic Model's declination for the place turns it
// to true north, and a calibrate step against the Sun or Moon takes out the compass's own error (often 5-15 deg).
// An arrow at the screen's edge leads to an object off the screen. Browsers give the sensors only to HTTPS pages, so
// on the LAN's http address it says so. The place stays on the device (VN-GEN-008).

export interface GuideTarget {
  id: number;
  name: string;
  alt: number;
  az: number;
}

type Status = "idle" | "asking" | "denied" | "following";

interface OrientationEventLike extends Event {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute?: boolean;
  webkitCompassHeading?: number;
}

type PermissionApi = { requestPermission?: () => Promise<"granted" | "denied" | "default"> };

const SUN = 10;
const MOON = 301;
const MS_PER_YEAR = 365.2425 * 86_400_000;

/** The decimal year now: the phone's compass reads today's field, whatever time the sky shows. */
const yearNow = (): number => 1970 + Date.now() / MS_PER_YEAR;

const fmtDecl = (d: number): string => `${Math.abs(d).toFixed(1)}° ${d >= 0 ? "E" : "W"}`;

/** Orientation from an event, alpha relative to magnetic north; iOS gives the heading in webkitCompassHeading. */
function readOrientation(e: OrientationEventLike): Orientation | null {
  if (e.beta === null || e.gamma === null) return null;
  if (typeof e.webkitCompassHeading === "number")
    return { alpha: 360 - e.webkitCompassHeading, beta: e.beta, gamma: e.gamma };
  if (e.alpha === null) return null;
  return { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
}

export function PhoneGuide({
  observer,
  look,
  targets,
  size,
  onLook,
}: {
  observer: Observer;
  look: Look;
  targets: readonly GuideTarget[];
  size: { w: number; h: number };
  onLook(look: { az: number; alt: number }): void;
}) {
  const [status, setStatus] = useState<Status>("idle");
  const [offset, setOffset] = useState(0);
  const [target, setTarget] = useState<number | null>(null);
  const [relative, setRelative] = useState(false);
  const last = useRef<{ az: number; alt: number } | null>(null);
  const onLookRef = useRef(onLook);
  onLookRef.current = onLook;

  const secure = typeof window !== "undefined" && window.isSecureContext === true;
  const Api = (
    typeof window !== "undefined" ? (window as unknown as Record<string, unknown>).DeviceOrientationEvent : undefined
  ) as PermissionApi | undefined;
  const decl = declinationDeg(observer.lat, observer.lon, observer.height ?? 0, yearNow());
  const correction = decl + offset;
  const correctionRef = useRef(correction);
  correctionRef.current = correction;

  useEffect(() => {
    if (status !== "following") return;
    const absolute = "ondeviceorientationabsolute" in window;
    const type = absolute ? "deviceorientationabsolute" : "deviceorientation";
    const on = (ev: Event) => {
      const e = ev as OrientationEventLike;
      const o = readOrientation(e);
      if (!o) return;
      setRelative(!absolute && e.absolute !== true && typeof e.webkitCompassHeading !== "number");
      const l = deviceLook(o, correctionRef.current);
      const p = last.current;
      // skip changes too small to see
      if (p && Math.abs(p.az - l.az) < 0.2 && Math.abs(p.alt - l.alt) < 0.2) return;
      last.current = l;
      onLookRef.current(l);
    };
    window.addEventListener(type, on);
    return () => window.removeEventListener(type, on);
  }, [status]);

  // a new correction (calibration) moves the view at once
  useEffect(() => {
    last.current = null;
  }, [correction]);

  const start = async () => {
    if (typeof Api?.requestPermission === "function") {
      setStatus("asking");
      let r: string;
      try {
        r = await Api.requestPermission();
      } catch {
        r = "denied";
      }
      setStatus(r === "granted" ? "following" : "denied");
      return;
    }
    setStatus("following");
  };

  // the view reads look.az; the target is at t.az: add the difference to the offset
  const calibrate = (t: GuideTarget) => setOffset(wrap180(offset + calibrationOffset(look.az, t.az)));

  const up = targets.filter((t) => t.alt > 0);
  const calibrators = up.filter((t) => t.id === SUN || t.id === MOON);
  const chosen = targets.find((t) => t.id === target) ?? null;
  const arrow = chosen && status === "following" ? arrowTo(look, chosen, size.w, size.h) : null;

  return (
    <>
      <section className={styles.guide} aria-label="Phone sky guide">
        <h3>Phone sky guide</h3>
        {!secure ? (
          <p role="note">
            The phone guide needs a secure (HTTPS) page: browsers give the motion sensors only to those. This address is
            plain http, as on the home network; open the site's https address (GitHub Pages) on the phone instead.
          </p>
        ) : !Api ? (
          <p role="note">This browser has no orientation sensor support.</p>
        ) : status === "idle" || status === "asking" ? (
          <button type="button" onClick={() => void start()} disabled={status === "asking"}>
            Follow my phone
          </button>
        ) : status === "denied" ? (
          <p role="alert">
            Motion sensor access was refused. Allow it in the browser's settings for this site, then try again.{" "}
            <button type="button" onClick={() => setStatus("idle")}>
              Try again
            </button>
          </p>
        ) : (
          <>
            <p>
              Hold the phone up and point its back at the sky.{" "}
              <button type="button" onClick={() => setStatus("idle")}>
                Stop
              </button>
            </p>
            <p className={styles.note}>
              Declination {fmtDecl(decl)} (NOAA World Magnetic Model 2025)
              {offset !== 0 ? `; calibrated ${offset >= 0 ? "+" : "−"}${Math.abs(offset).toFixed(1)}°` : ""}.
              {relative ? " This phone gives no compass heading: calibrate to set north." : ""}
            </p>
            <p>
              {calibrators.length === 0 ? (
                <span className={styles.note}>Calibrate when the Sun or Moon is up.</span>
              ) : (
                calibrators.map((t) => (
                  <button key={t.id} type="button" onClick={() => calibrate(t)}>
                    Point at the {t.name} and tap to calibrate
                  </button>
                ))
              )}
              {offset !== 0 && (
                <button type="button" onClick={() => setOffset(0)}>
                  Clear calibration
                </button>
              )}
            </p>
          </>
        )}
        {status === "following" && (
          <label>
            Guide me to{" "}
            <select value={target ?? ""} onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : null)}>
              <option value="">nothing</option>
              {targets.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                  {t.alt <= 0 ? " (below the horizon)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {chosen && status === "following" && !arrow && (
          <p role="status" className={styles.note}>
            {chosen.name} is in view.
          </p>
        )}
        <p className={styles.note}>Your place and the phone's readings stay on this device.</p>
      </section>
      {arrow && chosen && (
        <div
          className={styles.arrow}
          data-guide-arrow={chosen.id}
          role="status"
          style={{ left: `${arrow.x}px`, top: `${arrow.y}px` }}
        >
          <span aria-hidden="true" style={{ transform: `rotate(${arrow.angle}rad)` }}>
            ➜
          </span>{" "}
          {chosen.name}: turn {arrow.turnDeg.toFixed(0)}°
        </div>
      )}
    </>
  );
}
