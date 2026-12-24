import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { READOUT_INTERVAL_MS } from "../../core/readouts";
import type { SpaceWeather } from "../../core/spaceweather/model";
import { parseUtc } from "../../core/time/scales";
import { ensureSpaceWeather, spaceWeatherCache } from "../assets/spaceweather";
import aboutStyles from "../about/About.module.css";
import shareStyles from "../share/Share.module.css";
import { viewStore } from "../store/view";
import { AroundPart, SpokenSelection } from "./AroundYou";
import { cycleDays, offRatio, RESONANCES, speedUp, type Resonance } from "./resonance";
import { CYCLES_S, sound } from "./sound";
import { windTone, type WindTone } from "./wind";

// T-279 (VN-UI-010): the Sound dialog: a rhythm for each resonance at a chosen speed, and the solar wind's tone. What
// plays goes on when the dialog closes, so the wind can be heard as time runs; the top bar then has a Stop button.

const SIG3 = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 3 });
const minute = (iso: string) => iso.replace("T", " ").replace("Z", " UTC");
const shortName = (n: string) => n.replace("TRAPPIST-1 ", "");
const ratio = (r: Resonance) => r.voices.map((v) => v.orbits).join(":");
const span = (days: number) => (days < 1000 ? `${SIG3.format(days)} days` : `${SIG3.format(days / 365.25)} years`);

export function SoundDialog({ onClose }: { onClose: () => void }) {
  const playing = useStore(sound.store, (s) => s.playing);
  const cycleS = useStore(sound.store, (s) => s.cycleS);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  const toggle = (what: string, name: string) => (
    <button
      type="button"
      aria-label={`${playing === what ? "Stop" : "Play"} ${name}`}
      onClick={() => (playing === what ? sound.stop() : sound.play(what))}
    >
      {playing === what ? "Stop" : "Play"}
    </button>
  );

  return (
    <div className={aboutStyles.backdrop} onClick={onClose}>
      <div
        className={aboutStyles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sound-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="sound-title">Sound</h2>
        <h3>Resonances as rhythm</h3>
        <p>
          Worlds in resonance go round in whole-number ratios. Each beats once per orbit, and the faster it goes round
          the higher its note.
        </p>
        <p className={shareStyles.exportRow}>
          <label>
            One cycle lasts{" "}
            <select value={cycleS} onChange={(e) => sound.setCycle(Number(e.currentTarget.value))}>
              {CYCLES_S.map((s) => (
                <option key={s} value={s}>
                  {s} s
                </option>
              ))}
            </select>
          </label>
        </p>
        <ul>
          {RESONANCES.map((r) => (
            <li key={r.key} data-testid={`resonance-${r.key}`}>
              {toggle(r.key, r.name)} <strong>{r.name}</strong>, {ratio(r)}
              <br />
              <span className={shareStyles.exportNote}>
                {span(cycleDays(r))} a cycle, sped up {SIG3.format(speedUp(r, cycleS))} times. Periods:{" "}
                {r.voices.map((v) => `${shortName(v.name)} ${span(v.periodDays)}`).join(", ")} ({r.source}); within{" "}
                {SIG3.format(100 * offRatio(r))}% of the ratio.
              </span>
            </li>
          ))}
        </ul>
        <p className={shareStyles.exportNote}>
          The beats keep the exact ratio, which the orbits hold on average as their alignments slowly turn. They all
          start together here; the real worlds need not line up.
        </p>
        <h3>Solar wind</h3>
        <WindPart toggle={toggle("wind", "the solar wind")} />
        <h3>Around you</h3>
        <AroundPart toggle={toggle("around", "the objects around you")} on={playing === "around"} />
        <p className={shareStyles.exportNote}>What plays goes on when you close this; ♪ at the top stops it.</p>
        <button ref={closeRef} type="button" className={aboutStyles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function WindPart({ toggle }: { toggle: React.ReactNode }) {
  const [sw, setSw] = useState<SpaceWeather | null>(spaceWeatherCache.current);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState<WindTone | null>(null);
  useEffect(() => {
    let live = true;
    ensureSpaceWeather()
      .then((d) => live && setSw(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!sw) return;
    const update = () => setNow(windTone(sw, viewStore.getState().t));
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [sw]);

  if (failed) return <p>The solar wind data could not be loaded.</p>;
  if (!sw) return <p>Loading the solar wind…</p>;
  const { start, end } = sw.windSpan;
  if (!start || !end) return <p>This build holds no solar wind measurements.</p>;
  return (
    <>
      <p>
        {toggle} The wind measured near Earth (at L1) at the time shown, as a tone: 1 Hz for each km/s, louder when
        denser.
      </p>
      <p data-testid="wind-now">
        {now
          ? `${minute(now.hour.t)}: ${Math.round(now.hz)} km/s` +
            (now.hour.density === null ? "" : `, ${now.hour.density.toFixed(1)} protons/cm³`) +
            ` (${now.hour.source}, NOAA SWPC)`
          : `Silent: nothing measured at the time shown. This build holds ${minute(start)} to ${minute(end)}.`}
      </p>
      <p>
        <button
          type="button"
          onClick={() => {
            const v = viewStore.getState();
            v.setTime(parseUtc(start));
            v.setRate(3600);
            v.setPaused(false);
            sound.play("wind");
          }}
        >
          Play the measured day, 1 hour a second
        </button>
      </p>
    </>
  );
}

/** The top bar's Stop button, there only while something plays. */
export function StopSound({ className }: { className?: string | undefined }) {
  const playing = useStore(sound.store, (s) => s.playing);
  if (playing === null) return null;
  return (
    <button type="button" className={className} aria-label="Stop sound" title="Stop sound" onClick={() => sound.stop()}>
      ♪
    </button>
  );
}

export { SpokenSelection };
