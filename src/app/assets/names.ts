import { surfaceNames, type NamesFile, type SurfaceNames } from "../../core/names/surface";
import { loadAsset } from "./loader";

// T-103 (VN-EXT-008): a body's surface names, fetched from our own origin the first time they are to be shown.

/** Bodies with a file in public/names (tools/names/build.ts). */
export const NAMED_BODIES: readonly number[] = [199, 299, 301, 499];

const cache = new Map<number, SurfaceNames | "loading" | "failed">();

/** The body's names once they are in, else null (asked for on the first call; a failed file is not retried). */
export function namesFor(id: number): SurfaceNames | null {
  const c = cache.get(id);
  if (c === undefined) {
    cache.set(id, "loading");
    loadAsset(`names/${id}.json`)
      .then((buf) => {
        cache.set(id, surfaceNames(JSON.parse(new TextDecoder().decode(buf)) as NamesFile));
      })
      .catch(() => cache.set(id, "failed"));
  }
  return typeof c === "object" ? c : null;
}
