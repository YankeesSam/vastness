import type { DsnFile } from "../../core/dsn/types";
import { loadAsset } from "./loader";

// T-110 (VN-EXT-012): the DSN Now snapshot, fetched from our own origin the first time the layer is turned on.

let pending: Promise<DsnFile> | null = null;

/** The loaded file, for the frame loop: null until loadDsn has resolved. */
export const dsnCache: { current: DsnFile | null } = { current: null };

export function loadDsn(): Promise<DsnFile> {
  pending ??= loadAsset("dsn/dsn.json").then((buf) => {
    const f = JSON.parse(new TextDecoder().decode(buf)) as DsnFile;
    dsnCache.current = f;
    return f;
  });
  pending.catch(() => {
    pending = null; // a later toggle tries again
  });
  return pending;
}
