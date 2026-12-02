import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { preloadEphemeris } from "./app/assets/loader";
import { startUrlSync } from "./app/store/url-sync";
import { viewStore } from "./app/store/view";
import { applyTestParams, testParams } from "./app/testparams";

// VN-UI-002, VN-WEB-002: a shared link's fragment sets the view, which the fragment then mirrors.
startUrlSync(viewStore, window);
// F5: a reference view fixes the time (and camera, layers) before anything loads; it wins over a fragment.
applyTestParams(testParams, viewStore);

// VN-PRF-004: the first ephemeris chunks download while the app starts.
preloadEphemeris(viewStore.getState().t).catch(() => {
  // Reported by the scene, which awaits the same promise.
});

// VN-WEB-003: the service worker (built only into the production app) keeps the shell and every file viewed for
// offline use. Registered after load, so its precache does not compete with the first render (VN-PRF-004). Files
// that finish loading before it controls the page (the first visit's planets) are handed to it to cache: every
// completed resource is collected from the start and posted once there is a controller.
if (import.meta.env.PROD && "serviceWorker" in navigator && typeof PerformanceObserver !== "undefined") {
  const sw = navigator.serviceWorker;
  let pending: string[] = [];
  const flush = () => {
    if (!sw.controller || pending.length === 0) return;
    sw.controller.postMessage({ type: "loaded", urls: pending });
    pending = [];
  };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) pending.push(e.name);
    flush();
  }).observe({ type: "resource", buffered: true });
  sw.addEventListener("controllerchange", flush);
  window.addEventListener("load", () => {
    sw.register("sw.js").catch(() => {
      // Without a worker the app still runs online.
    });
  });
}

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root element");
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
