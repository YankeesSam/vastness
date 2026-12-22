import type { HazardFile } from "../../core/neo/types";
import type { UncertaintyFile } from "../../core/uncertainty";
import { loadAsset } from "./loader";

// T-121 (VN-EXT-019): the impact hazard file (Sentry, Scout, fireballs), fetched from our own origin the first time
// the layer is turned on.

let pending: Promise<HazardFile> | null = null;

/** The loaded file, for the frame loop: null until loadHazard has resolved. */
export const hazardCache: { current: HazardFile | null } = { current: null };

export function loadHazard(): Promise<HazardFile> {
  pending ??= loadAsset("neo/hazard.json").then((buf) => {
    const f = JSON.parse(new TextDecoder().decode(buf)) as HazardFile;
    hazardCache.current = f;
    return f;
  });
  pending.catch(() => {
    pending = null; // a later toggle tries again
  });
  return pending;
}

let pendingClouds: Promise<UncertaintyFile> | null = null;

/** T-278 (VN-SCN-026): the orbit covariances, fetched the first time their layer is turned on. */
export function loadUncertainty(): Promise<UncertaintyFile> {
  pendingClouds ??= loadAsset("neo/uncertainty.json").then(
    (buf) => JSON.parse(new TextDecoder().decode(buf)) as UncertaintyFile,
  );
  pendingClouds.catch(() => {
    pendingClouds = null;
  });
  return pendingClouds;
}
