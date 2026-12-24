import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { createReadout, READOUT_INTERVAL_MS, readouts, type DistanceUnit, type Readout } from "../../core/readouts";
import shareStyles from "../share/Share.module.css";
import { loadEphemeris } from "../assets/loader";
import { CATALOG_BY_ID } from "../catalog";
import { viewStore } from "../store/view";
import { bearings } from "./bearings";
import { sound } from "./sound";
import { heard, whereText } from "./spatial";
import { createSpeaker, spokenPlace } from "./speak";

// T-280 (VN-ACC-005): the sound around you: the panned notes are played by sound.ts; this says the selected object's
// name, distance and light-time when it is chosen (or chosen again), and shows in the dialog what sounds and where.

const EARTH = 399;
const nameOf = (id: number): string => CATALOG_BY_ID.get(id)?.name ?? `object ${id}`;

/** The object's read-outs at the time shown, its files loaded first; null where it has no position then. */
async function placeOf(eph: Ephemeris, id: number): Promise<Readout | null> {
  if (!eph.has(id)) return null;
  const t = viewStore.getState().t;
  await eph.load(t, [id, EARTH]).catch(() => undefined);
  const body = new Float64Array(6);
  const earth = new Float64Array(6);
  if (eph.state(id, t, body) !== "ok" || eph.state(EARTH, t, earth) !== "ok") return null;
  return readouts(body, earth, createReadout());
}

/** Speaks while the sound around you is on; renders the live region used where the browser has no voice. */
export function SpokenSelection({ units }: { units: DistanceUnit }) {
  const on = useStore(sound.store, (s) => s.playing === "around");
  const [text, setText] = useState("");
  const unitsRef = useRef(units);
  unitsRef.current = units;
  useEffect(() => {
    if (!on) return;
    bearings.wanted = true;
    const speaker = createSpeaker(typeof speechSynthesis === "undefined" ? undefined : speechSynthesis, setText);
    let asked = 0;
    const speak = async () => {
      const n = ++asked;
      const id = viewStore.getState().selection;
      if (id === null) return speaker.stop();
      const r = await placeOf(await loadEphemeris(), id).catch(() => null);
      if (n === asked) await speaker.say(spokenPlace(nameOf(id), id, r, unitsRef.current));
    };
    void speak();
    const unsubscribe = viewStore.subscribe((s, prev) => {
      // choosing the selected object again says it again; choosing another changes both, a moment apart
      if (s.selection !== prev.selection || s.targetSeq !== prev.targetSeq) void speak();
    });
    return () => {
      asked = -1;
      bearings.wanted = false;
      bearings.list = [];
      unsubscribe();
      speaker.stop();
      setText("");
    };
  }, [on]);
  return (
    <div className="visually-hidden" role="status" aria-live="polite" aria-label="Spoken selection">
      {text}
    </div>
  );
}

/** The dialog's part: the button, what the notes mean and what sounds now. */
export function AroundPart({ toggle, on }: { toggle: React.ReactNode; on: boolean }) {
  const [now, setNow] = useState("");
  useEffect(() => {
    if (!on) return;
    const update = () =>
      setNow(
        heard(bearings.list)
          .map((b) => `${nameOf(b.id)} (${whereText(b)})`)
          .join(", ") || "nothing near the view direction",
      );
    update();
    const timer = setInterval(update, READOUT_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [on]);
  return (
    <>
      <p>
        {toggle} The labelled objects near where the camera looks sound in turn, left to right, each from its own
        direction (use headphones). The object you select sounds twice, and its name, distance and light-time are
        spoken; select it again to hear them again.
      </p>
      <p className={shareStyles.exportNote}>
        From low to high: the Sun, planets, dwarf planets and asteroids, moons, comets, spacecraft, stars. Turn the
        camera with the arrow keys.
      </p>
      {on && <p data-testid="around-now">Sounding now: {now}.</p>}
    </>
  );
}
