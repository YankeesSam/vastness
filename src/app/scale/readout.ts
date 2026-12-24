// VN-SCL-004, VN-SCL-005: what the scene measures each frame for the DOM overlays (the scale bar). Written by the
// scene in its frame loop, read by the overlays in theirs; a plain object so nothing re-renders per frame.

export interface ViewReadout {
  /** Width of the view at the focus, km. */
  widthKm: number;
  /** VN-CAM-007 (D-044): riding along there is no focus to measure at: the horizontal and vertical fields, degrees. */
  rideFov: { h: number; v: number } | null;
  /** Voyager 1's true distance from the Sun, km, or null when it is not placed. */
  voyager1Km: number | null;
}

/** VN-INF-026: where the camera is, for the emptiness meter. */
export interface CameraPlace {
  /** False until the Sun is placed, and in exaggerated scale, where heights above a body mean nothing. */
  ok: boolean;
  /** Camera from the Sun, km, ecliptic J2000. */
  readonly sun: Float64Array;
  /** Horizons ID of the body whose air is densest at the camera, or null, and the height above its surface, km. */
  airId: number | null;
  heightKm: number;
}

export const cameraPlace: CameraPlace = { ok: false, sun: new Float64Array(3), airId: null, heightKm: 0 };

export const viewReadout: ViewReadout = { widthKm: 0, rideFov: null, voyager1Km: null };
