import type { Bearing } from "./spatial";

// T-280 (VN-ACC-005): where the shown objects are from the camera, written by the scene each frame while the sound
// around you is on and read by it; a plain object, like viewReadout, so nothing re-renders per frame. The sound's own
// code loads only when asked for, so this holds no more than the hand-over.

export const bearings: { wanted: boolean; list: Bearing[] } = { wanted: false, list: [] };
