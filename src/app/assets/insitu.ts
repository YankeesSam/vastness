import type { InsituFile } from "../../core/insitu/types";
import { loadAsset } from "./loader";

// T-109 (VN-EXT-013): a spacecraft's in-situ file, fetched from our own origin the first time it is selected.

const pending = new Map<string, Promise<InsituFile>>();

export function loadInsitu(file: string): Promise<InsituFile> {
  let p = pending.get(file);
  if (!p) {
    p = loadAsset(`insitu/${file}.json`).then((buf) => JSON.parse(new TextDecoder().decode(buf)) as InsituFile);
    pending.set(file, p);
    p.catch(() => pending.delete(file)); // a later selection tries again
  }
  return p;
}
