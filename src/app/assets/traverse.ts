import { readTraverse, type Traverse, type TraverseFile } from "../../core/traverse";
import { loadAsset } from "./loader";

// T-140 (VN-EXT-031): rover traverses, fetched from our own origin (public/traverse) the first time a rover's site is
// near the camera or selected.

const pending = new Map<number, Promise<Traverse>>();

/** Loaded traverses by landing site ID, for the frame loop. */
export const traverseCache = new Map<number, Traverse>();

export function loadTraverse(site: number): Promise<Traverse> {
  let p = pending.get(site);
  if (!p) {
    p = loadAsset(`traverse/${site}.json`).then((buf) => {
      const t = readTraverse(JSON.parse(new TextDecoder().decode(buf)) as TraverseFile);
      traverseCache.set(site, t);
      return t;
    });
    p.catch(() => pending.delete(site)); // a later look tries again
    pending.set(site, p);
  }
  return p;
}
