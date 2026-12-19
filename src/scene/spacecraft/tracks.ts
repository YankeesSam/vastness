import { loadAsset } from "../../app/assets/loader";
import {
  attitudeEntry,
  readAttitude,
  type AttitudeEntry,
  type AttitudeIndexFile,
  type AttitudeTrack,
  type PointingEntry,
} from "../../core/attitude/track";
import { attitude } from "./attitude";

// T-106 (VN-EXT-011): the measured attitude tracks (public/attitude), the index once and a track only when its
// spacecraft's model is drawn; until then, and where there is none, the model keeps its conventional attitude.

let index: Promise<AttitudeIndexFile> | null = null;

/** public/attitude/index.json, fetched once; rejects where it cannot be read. */
export function loadAttitudeIndex(): Promise<AttitudeIndexFile> {
  index ??= loadAsset("attitude/index.json").then((b) => JSON.parse(new TextDecoder().decode(b)) as AttitudeIndexFile);
  return index;
}

const pointingTracks = new Map<string, Promise<AttitudeTrack>>();

/** T-258 (VN-CAM-007): a camera pointing track (public/attitude), fetched once per file. */
export function loadPointing(entry: PointingEntry): Promise<AttitudeTrack> {
  let p = pointingTracks.get(entry.file);
  if (!p) {
    p = loadAsset(`attitude/${entry.file}`).then((b) => readAttitude(b));
    pointingTracks.set(entry.file, p);
    p.catch(() => pointingTracks.delete(entry.file));
  }
  return p;
}

export interface MeasuredTrack {
  track: AttitudeTrack;
  /** The fixed turn from model to body axes, column-major 4x4 (upper-left 3x3). */
  turn: Float64Array;
}

interface Slot {
  entry: AttitudeEntry | null;
  value: MeasuredTrack | null;
  loading: boolean;
}

export class AttitudeTracks {
  private idx: AttitudeIndexFile | null = null;
  private asked = false;
  private readonly slots = new Map<number, Slot>();

  constructor(private readonly loaded: () => void) {}

  /** The track for catalog ID `id`, starting its download when first asked; null until loaded, or where none. */
  get(id: number): MeasuredTrack | null {
    if (!this.idx) {
      if (!this.asked) {
        this.asked = true;
        loadAttitudeIndex()
          .then((i) => {
            this.idx = i;
            this.loaded();
          })
          .catch(() => undefined);
      }
      return null;
    }
    let s = this.slots.get(id);
    if (!s) {
      s = { entry: attitudeEntry(this.idx, id), value: null, loading: false };
      this.slots.set(id, s);
    }
    if (s.entry && !s.value && !s.loading) {
      s.loading = true;
      const { entry } = s;
      const slot = s;
      loadAsset(`attitude/${entry.file}`)
        .then((b) => {
          const turn = new Float64Array(16);
          const { primary: p, secondary: q } = entry.turn;
          if (!attitude(p.model, q.model, p.body, q.body, turn)) return;
          slot.value = { track: readAttitude(b), turn };
          this.loaded();
        })
        .catch(() => undefined);
    }
    return s.value;
  }
}
