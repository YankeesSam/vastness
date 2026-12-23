import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { formatUtc } from "../../core/time/scales";
import { getCapture, type Capture, type Recording } from "../../scene/capture";
import { viewStore, type Layer, type ViewState } from "../store/view";
import aboutStyles from "../about/About.module.css";
import styles from "./Share.module.css";
import { exportSize, stampCredits } from "./frame";

export { exportSize, stampCredits };

// VN-WEB-006 (T-260): export the view as a PNG at a chosen multiple of the window size, or record a time-lapse of
// it to a video file with MediaRecorder. Both carry the credit lines of what is shown, drawn into the picture. All in
// the browser: nothing is sent anywhere.

/** Multiples offered for the picture. */
export const MULTIPLES = [1, 2, 3, 4] as const;

/** Credit lines per layer, in the order drawn; Horizons is always there. Wording follows About (VN-UI-004). */
const LAYER_CREDITS: [Layer, string][] = [
  [
    "textures",
    "Textures: Solar System Scope (CC BY 4.0), based on NASA data; Earth days: NASA GIBS; night lights: NASA Black Marble; moon maps: NASA, USGS",
  ],
  ["stars", "Stars: Yale Bright Star Catalogue (NASA HEASARC); ESA Gaia DR3"],
  ["milkyway", "Milky Way: ESO/S. Brunier (CC BY 4.0)"],
  ["constellations", "Constellations: d3-celestial, Olaf Frohn (BSD 3-Clause)"],
  ["exoplanets", "Exoplanets: NASA Exoplanet Archive"],
  ["smallbodies", "Small bodies: IAU Minor Planet Center (MPCORB)"],
  ["spaceweather", "Space weather: NASA DONKI (CCMC), SOHO/LASCO CDAW, NOAA SWPC"],
  ["topography", "Topography: USGS Astrogeology, NASA PDS, NOAA NCEI ETOPO 2022"],
  ["names", "Surface names: IAU WGPSN and USGS Gazetteer of Planetary Nomenclature"],
  ["dsn", "Deep Space Network: NASA/JPL-Caltech DSN Now"],
  ["hazard", "Near-Earth objects: NASA/JPL CNEOS"],
  ["uncertainty", "Orbit uncertainties: NASA/JPL Small-Body Database"],
  [
    "beyond",
    "Stellar encounters: Bailer-Jones and Farnocchia 2019; Bailer-Jones et al. 2018; Mamajek et al. 2015; ESA Gaia DR2",
  ],
  ["currentsheet", "Current sheet: Wilcox Solar Observatory, Stanford University"],
  ["dust", "Dust: Kelsall et al. 1998 (COBE/DIRBE); Venus' ring: Jones et al. 2013, Stenborg et al. 2021"],
  ["ism", "Local cloud: Linsky et al. 2019; Local Bubble: Zucker et al. 2022"],
];

/** The lines drawn into an exported picture or video: the app, the time shown, then the sources of what is on. */
export function exportCredits(view: Pick<ViewState, "t" | "layers">): string[] {
  const time = formatUtc(view.t, 0).replace("T", " ").replace("Z", " UTC");
  const lines = [`Vastness · ${time}`, "Positions: NASA/JPL Horizons (JPL, Caltech)"];
  for (const [layer, line] of LAYER_CREDITS) if (view.layers[layer]) lines.push(line);
  return lines;
}

/** A file name with the time shown, safe on every file system. */
export function exportName(t: number, ext: string): string {
  return `vastness-${formatUtc(t, 0).replace(/:/g, "-")}.${ext}`;
}

/** The first video type this browser records, or null when it cannot. */
export function recorderType(isSupported: (type: string) => boolean): string | null {
  for (const type of ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"])
    if (isSupported(type)) return type;
  return null;
}

/** Offers a blob as a download. */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const canRecord = () =>
  typeof MediaRecorder !== "undefined" &&
  typeof HTMLCanvasElement.prototype.captureStream === "function" &&
  recorderType((t) => MediaRecorder.isTypeSupported(t)) !== null;

export interface ExportProps {
  onClose: () => void;
  store?: StoreApi<ViewState>;
  capture?: Capture | null;
  save?: (blob: Blob, name: string) => void;
  recordable?: boolean;
}

/** The export dialog: picture size and Save picture; Record time-lapse and Stop. */
export function Export({ onClose, store = viewStore, capture, save = download, recordable }: ExportProps) {
  const cap = capture === undefined ? getCapture() : capture;
  const canVideo = recordable ?? canRecord();
  const [multiple, setMultiple] = useState(2);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [rec, setRec] = useState<{ recording: Recording; start: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const rate = useStore(store, (s) => s.rate);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const recRef = useRef(rec);
  recRef.current = rec;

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
      recRef.current?.recording.cancel(); // closing stops a recording without saving it
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  useEffect(() => {
    if (!rec) return;
    const timer = setInterval(() => setElapsed(Math.floor((performance.now() - rec.start) / 1000)), 250);
    return () => clearInterval(timer);
  }, [rec]);

  const picture = async () => {
    if (!cap) return;
    setBusy(true);
    try {
      const view = store.getState();
      const shot = await cap.picture(multiple, exportCredits(view));
      save(shot.blob, exportName(view.t, "png"));
      setStatus(`Saved ${shot.width} × ${shot.height} PNG`);
    } catch (err) {
      console.error("export:", err);
      setStatus("The picture could not be made");
    } finally {
      setBusy(false);
    }
  };

  const record = () => {
    if (!cap) return;
    const type = recorderType((t) => MediaRecorder.isTypeSupported(t));
    if (!type) return;
    const recording = cap.record(type, () => exportCredits(store.getState()));
    setElapsed(0);
    setStatus("Recording");
    setRec({ recording, start: performance.now() });
  };

  const stop = async () => {
    if (!rec) return;
    setRec(null);
    const view = store.getState();
    const blob = await rec.recording.stop();
    if (blob.size === 0) {
      setStatus("Nothing was recorded: the view drew no frames");
      return;
    }
    save(blob, exportName(view.t, blob.type.includes("mp4") ? "mp4" : "webm"));
    setStatus(`Saved ${Math.round(blob.size / 1024)} kB video`);
  };

  return (
    <div className={aboutStyles.backdrop} onClick={onClose}>
      <div
        className={aboutStyles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="export-title">Export the view</h2>
        {!cap && <p>The 3D view is not running, so there is nothing to export.</p>}
        <p className={styles.exportRow}>
          <label>
            Size{" "}
            <select value={multiple} onChange={(e) => setMultiple(Number(e.currentTarget.value))}>
              {MULTIPLES.map((m) => (
                <option key={m} value={m}>
                  {m}× the window
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={!cap || busy} onClick={() => void picture()}>
            Save picture
          </button>
        </p>
        {canVideo ? (
          <p className={styles.exportRow}>
            {rec ? (
              <button type="button" onClick={() => void stop()}>
                Stop and save ({elapsed} s)
              </button>
            ) : (
              <button type="button" disabled={!cap} onClick={record}>
                Record time-lapse
              </button>
            )}
            <span>Records the view as it plays, at the current speed ({rate}× real time).</span>
          </p>
        ) : (
          <p>This browser cannot record video from the page (MediaRecorder is missing).</p>
        )}
        <p className={styles.status} role="status">
          {status}
        </p>
        <p className={styles.exportNote}>
          The picture and the video carry the credit lines of what is shown. Labels and panels are not drawn in.
        </p>
        <button ref={closeRef} type="button" className={aboutStyles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
