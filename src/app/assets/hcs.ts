import { openHcs, type Hcs } from "../../core/spaceweather/hcs";
import { decodeHcs } from "../../core/spaceweather/hcsfile";
import { loadAsset } from "./loader";

// T-288 (VN-SCN-031): the current sheet's maps (public/spaceweather/hcs.bin, 1.4 MB), fetched from our own origin the
// first time the layer is turned on.

let pending: Promise<Hcs> | null = null;

export function loadHcs(): Promise<Hcs> {
  pending ??= loadAsset("spaceweather/hcs.bin").then((buf) => openHcs(decodeHcs(buf)));
  pending.catch(() => {
    pending = null; // a later toggle tries again
  });
  return pending;
}
