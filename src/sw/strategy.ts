// VN-WEB-003: what the service worker does with each request, kept pure so it is tested without a worker. Paths are
// relative to the service worker's scope (the app's base), without a query.

export interface SwConfig {
  /** Digest of the shell list and the data map: a new build gets a new shell cache. */
  version: string;
  /** The app shell, precached on install: index.html, the hashed bundle files, the web manifest and its icons. */
  shell: string[];
  /** Every published data file (ephemeris chunks, models, textures...) and a hash of its content. */
  data: Record<string, string>;
}

export type Route = "navigate" | "shell" | "data" | "network";

export function route(path: string, mode: string, config: SwConfig): Route {
  if (mode === "navigate") return "navigate";
  if (config.shell.includes(path)) return "shell";
  if (Object.hasOwn(config.data, path)) return "data";
  return "network";
}

/** The cache key of a data file: its path and content hash, so a file is fetched again only when its content changes. */
export function dataKey(path: string, config: SwConfig): string | null {
  const hash = config.data[path];
  return hash === undefined ? null : `${path}?v=${hash}`;
}

/** Cached data keys that no longer match a published file's content. */
export function staleKeys(keys: readonly string[], config: SwConfig): string[] {
  return keys.filter((key) => {
    const q = key.lastIndexOf("?v=");
    return q < 0 || config.data[key.slice(0, q)] !== key.slice(q + 3);
  });
}

/**
 * The data files among URLs the page loaded before the worker controlled it (the first visit's planets), each with
 * its cache key, once, in order.
 */
export function backfill(urls: readonly string[], scope: string, config: SwConfig): { url: string; key: string }[] {
  const base = new URL(scope);
  const seen = new Set<string>();
  const out: { url: string; key: string }[] = [];
  for (const raw of urls) {
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      continue;
    }
    if (u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) continue;
    const path = u.pathname.slice(base.pathname.length);
    const key = dataKey(path, config);
    if (key === null || seen.has(key)) continue;
    seen.add(key);
    out.push({ url: base.href + path, key });
  }
  return out;
}
