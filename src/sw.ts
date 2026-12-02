import { backfill, dataKey, route, staleKeys, type SwConfig } from "./sw/strategy";

// VN-WEB-003, ADR-0005: the service worker. Built by the vastness-sw plugin in vite.config.ts, which defines
// __SW_CONFIG__ (the shell list, every published data file's content hash and their digest) and emits sw.js at the
// base. It only ever fetches its own origin.
//
// - page loads: network first, the cached index.html when offline;
// - the shell (index.html, hashed bundle files, manifest, icons): precached on install, served from the cache;
// - data files (ephemeris chunks, models, textures...): cache first under path?v=<content hash>, so whatever the
//   user has viewed works offline and survives a new build unless its content changed;
// - anything else: network first, the cache as fallback.
// The first visit loads its planets before the worker controls the page; the page then posts the URLs it loaded
// ({ type: "loaded", urls }) and the data files among them are cached.

declare const __SW_CONFIG__: SwConfig;

// The DOM and WebWorker libraries clash in one program, so the little of the worker scope used here is typed locally.
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(r: Promise<Response>): void;
}
interface WorkerScope {
  registration: { scope: string };
  location: Location;
  skipWaiting(): Promise<void>;
  clients: { claim(): Promise<void> };
  addEventListener(type: "install" | "activate", l: (e: ExtendableEvent) => void): void;
  addEventListener(type: "fetch", l: (e: FetchEvent) => void): void;
  addEventListener(type: "message", l: (e: ExtendableEvent & { data: unknown }) => void): void;
}

const sw = self as unknown as WorkerScope;
const config = __SW_CONFIG__;
const SHELL = `vastness-shell-${config.version}`;
const DATA = "vastness-data";
const scope = new URL(sw.registration.scope);

const url = (path: string) => new URL(path, scope).href;

sw.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await cache.addAll(config.shell.map((p) => new Request(url(p), { cache: "reload" })));
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("vastness-shell-") && name !== SHELL) await caches.delete(name);
      }
      const data = await caches.open(DATA);
      const keys = (await data.keys()).map((r) => r.url.slice(scope.href.length));
      for (const key of staleKeys(keys, config)) await data.delete(url(key));
      await sw.clients.claim();
    })(),
  );
});

async function networkFirst(request: Request, fallback: string | Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch (err) {
    const cached = await caches.match(fallback, { ignoreSearch: typeof fallback === "string" });
    if (cached) return cached;
    throw err;
  }
}

async function shell(request: Request, path: string): Promise<Response> {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(url(path));
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) await cache.put(url(path), res.clone());
  return res;
}

async function data(request: Request, key: string): Promise<Response> {
  const cache = await caches.open(DATA);
  const cached = await cache.match(url(key));
  if (cached) return cached;
  const res = await fetch(request);
  if (res.ok) await cache.put(url(key), res.clone());
  return res;
}

sw.addEventListener("fetch", (e) => {
  const request = e.request;
  if (request.method !== "GET") return;
  const target = new URL(request.url);
  if (target.origin !== scope.origin || !target.href.startsWith(scope.href)) return;
  const path = target.pathname.slice(scope.pathname.length);
  switch (route(path, request.mode, config)) {
    case "navigate":
      e.respondWith(networkFirst(request, url("index.html")));
      return;
    case "shell":
      e.respondWith(shell(request, path));
      return;
    case "data":
      e.respondWith(data(request, dataKey(path, config)!));
      return;
    case "network":
      e.respondWith(networkFirst(request, request));
  }
});

sw.addEventListener("message", (e) => {
  const msg = e.data as { type?: unknown; urls?: unknown };
  if (msg?.type !== "loaded" || !Array.isArray(msg.urls)) return;
  const urls = msg.urls.filter((u): u is string => typeof u === "string");
  e.waitUntil(
    (async () => {
      const cache = await caches.open(DATA);
      for (const { url: src, key } of backfill(urls, scope.href, config)) {
        if (await cache.match(url(key))) continue;
        try {
          const res = await fetch(src);
          if (res.ok) await cache.put(url(key), res);
        } catch {
          // Offline already: the next online visit fetches it through the worker.
        }
      }
    })(),
  );
});
