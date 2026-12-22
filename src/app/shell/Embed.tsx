import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useStore } from "zustand";
import { SceneView } from "../../scene/SceneView";
import { Announcements, DescribedView } from "../a11y/Announcements";
import { LoadingIndicator } from "../assets/LoadingIndicator";
import { getDevice } from "../device";
import { Fallback } from "../fallback/Fallback";
import { useShortcuts } from "../keys/useShortcuts";
import { bindQualityPrefs, bindSkyPrefs, createPrefsStore } from "../settings/prefs";
import { shareUrl } from "../share/Share";
import { addressFragment } from "../store/url-sync";
import { useView, viewStore } from "../store/view";
import { browserOffset, formatTimeLabel, inputValue } from "../time/zone";
import { FALLBACK_OBJECTS, useViewInsets } from "./Shell";
import styles from "./Embed.module.css";

// VN-WEB-007 (T-273): `?embed=1`, for an iframe on another site: the view, the time, play and a link to the full app.
// The view comes from the address's fragment, so any shared link becomes an embed by adding ?embed=1 before its #.
// Any site may frame the app: ADR-0005.

/** The full app's address at the view shown now, with the link's question if it asks one (VN-WEB-008). */
const fullAppUrl = (): string => shareUrl(location.href, addressFragment(viewStore));

const nothing = (): void => {};

export function Embed() {
  const [prefsStore] = useState(createPrefsStore);
  const prefs = useStore(prefsStore, (s) => s.prefs);
  useEffect(() => bindSkyPrefs(viewStore, prefsStore), [prefsStore]);
  useEffect(() => bindQualityPrefs(viewStore, prefsStore, getDevice().info), [prefsStore]);
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    document.documentElement.dataset.text = prefs.largeText ? "large" : "normal";
  }, [prefs.theme, prefs.largeText]);
  const [webgl2] = useState(() => getDevice().webgl2);

  const paused = useView((s) => s.paused);
  // strings, so the bar renders once per shown second and not per frame
  const label = useView((s) => formatTimeLabel(s.t, prefs.zone, browserOffset));
  const utc = useView((s) => inputValue(s.t, "utc"));

  const shell = useRef<HTMLDivElement>(null);
  const none = useRef<HTMLElement>(null);
  useViewInsets({ top: none, side: none, inspector: none, shell });
  useShortcuts({
    togglePlay: () => viewStore.getState().togglePlay(),
    now: () => viewStore.getState().now(),
    search: nothing,
    follow: nothing,
    help: nothing,
  });

  // The view moves on without a render, so the link is brought up to date just before it is used.
  const [href] = useState(fullAppUrl);
  const refresh = (e: SyntheticEvent<HTMLAnchorElement>) => {
    e.currentTarget.href = fullAppUrl();
  };

  return (
    <div ref={shell} className={styles.embed}>
      {webgl2 ? (
        <DescribedView id="view" className={styles.view}>
          <SceneView />
        </DescribedView>
      ) : (
        <Fallback objects={FALLBACK_OBJECTS} units={prefs.units} onChoose={(id) => viewStore.getState().select(id)} />
      )}
      <Announcements />
      <footer className={styles.bar} aria-label="Time">
        <button type="button" aria-label={paused ? "Play" : "Pause"} onClick={() => viewStore.getState().togglePlay()}>
          {paused ? "▶" : "❚❚"}
        </button>
        <time dateTime={`${utc}Z`}>{label}</time>
        <LoadingIndicator />
        <a
          className={styles.open}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          onPointerDown={refresh}
          onFocus={refresh}
          onClick={refresh}
        >
          Open in Vastness
        </a>
      </footer>
    </div>
  );
}
