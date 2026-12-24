import { lazy, type RefObject, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { PRESETS, presetCamera } from "../../core/camera/presets";
import { FamousViews } from "../presets/FamousViews";
import { DRAWN_BODIES } from "../../scene/bodies/positions";
import { CATALOG, CATALOG_BY_ID } from "../catalog";
import { OBJECT_LIST_ID, OBJECT_SEARCH_ID, ObjectList, ObjectSearch } from "../objects/ObjectList";
import { Announcements, DescribedView } from "../a11y/Announcements";
import { HelpDialog } from "../keys/HelpDialog";
import { useShortcuts } from "../keys/useShortcuts";
import { SceneView } from "../../scene/SceneView";
import { About } from "../about/About";
import { LoadingIndicator } from "../assets/LoadingIndicator";
import { Inspector } from "../inspector/Inspector";
import { setViewInsets } from "../../scene/camera/insets";
import { EmptinessMeter } from "../scale/EmptinessMeter";
import { ScaleBar } from "../scale/ScaleBar";
import { SmallBodyNote } from "../scale/SmallBodyNote";
import { TopoLegend } from "../scale/TopoLegend";
import { ScaleNote, ScaleSelect } from "../scale/ScaleControls";
import { LayersButton } from "./LayersButton";
import { Share, ShareResult, useShare } from "../share/Share";
import { ChallengePanel } from "../share/ChallengePanel";
import { ChallengeMaker } from "../share/ChallengeMaker";
import { Export } from "../share/Export";
import { Poster } from "../share/Poster";
import { chooseTier } from "../../core/quality";
import { getDevice } from "../device";
import { Fallback } from "../fallback/Fallback";
import { bindQualityPrefs, bindSkyPrefs, createPrefsStore, type Prefs } from "../settings/prefs";
import { StatsOverlay } from "../stats/StatsOverlay";
import { useView, viewStore } from "../store/view";
import { testParams } from "../testparams";
import { MenuButton } from "./MenuButton";
import { Section } from "../ui/Section";
import styles from "./Shell.module.css";
import { SelectionTimeline } from "../time/Timeline";
import { TIME_BAR_ID, TimeBar } from "../time/TimeBar";
import { HowVastTour } from "../tour/Tour";
import { GroundView } from "../sky/GroundView";
import { Walk } from "../walk/Walk";
import type { Observer } from "../../core/sky/localsky";
import { Welcome } from "../welcome/Welcome";

// VN-DOC-004: the user guide loads only when opened
const UserGuide = lazy(() => import("../help/UserGuide"));
// T-279 (VN-UI-010, VN-PRF-004): so does everything to do with sound
const SoundDialog = lazy(() => import("../audio/SoundDialog").then((m) => ({ default: m.SoundDialog })));
const SpokenSelection = lazy(() => import("../audio/SoundDialog").then((m) => ({ default: m.SpokenSelection })));
const StopSound = lazy(() => import("../audio/SoundDialog").then((m) => ({ default: m.StopSound })));

// T-281 (VN-UI-011): and ambient mode
const Ambient = lazy(() => import("../ambient/Ambient").then((m) => ({ default: m.Ambient })));

// VN-UI-001: full-window 3D view under a top bar (search, time, scale mode, menu), a collapsible side panel
// (object list, info panel) and a bottom time bar. Choosing an object selects it and flies the camera to it
// (VN-CAM-002); the info panel shows its read-outs (VN-INF-001). Scale mode and layers: VN-SCL-001, VN-SCL-002.
/** The Sun, planets and Moon in the order they are listed (from the Sun outwards). */
const OBJECT_ORDER = DRAWN_BODIES.map((b) => b.horizonsId);
/** VN-ACC-004: every catalog object for the fallback table: the bodies in OBJECT_ORDER, then the rest as listed. */
export const FALLBACK_OBJECTS = [
  ...OBJECT_ORDER.flatMap((id) => CATALOG.objects.filter((o) => o.id === id)),
  ...CATALOG.objects.filter((o) => !(OBJECT_ORDER as readonly number[]).includes(o.id)),
];

/** VN-CAT-003, VN-CAM-002: choosing an object selects it and flies the camera there. */
function chooseObject(id: number): void {
  viewStore.getState().select(id);
  viewStore.getState().setTarget(id);
}

/** T-249: where the ground view first stands. */
const NEW_YORK: Observer = { body: 399, lat: 40.7128, lon: -74.006 };

/** T-153 (VN-ACC-001): the 3D view, a skip link's target. */
const VIEW_ID = "view";

/** A skip link moves focus to its target (tabindex -1) without changing the URL's hash, which the share link owns. */
function skipTo(id: string) {
  return (e: { preventDefault(): void }) => {
    e.preventDefault();
    document.getElementById(id)?.focus();
  };
}

/** VN-PRF-005: the width under which panels become bottom sheets. */
export const NARROW_QUERY = "(max-width: 767.98px)";
const narrow = (): boolean => typeof matchMedia === "function" && matchMedia(NARROW_QUERY).matches;

/** VN-PRF-005: whether the screen is narrow, following changes (rotation, resize). */
function useNarrow(): boolean {
  const [is, setIs] = useState(narrow);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const m = matchMedia(NARROW_QUERY);
    const on = () => setIs(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return is;
}

/**
 * VN-UI-001 (T-151, D-025): measures how far the bars and panels reach into the view and hands it to the camera, so
 * its target is centred in the free area. On a narrow screen the sheet covers the view from the bottom.
 */
export function useViewInsets(refs: {
  top: RefObject<HTMLElement | null>;
  side: RefObject<HTMLElement | null>;
  inspector: RefObject<HTMLElement | null>;
  shell: RefObject<HTMLElement | null>;
}): void {
  useLayoutEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const r = (el: HTMLElement | null) => (el && !el.hidden ? el.getBoundingClientRect() : null);
      const top = r(refs.top.current);
      const side = r(refs.side.current);
      const insp = r(refs.inspector.current);
      const bar = refs.shell.current?.querySelector<HTMLElement>(":scope > footer") ?? null;
      const bottom = r(bar);
      const sheet = narrow();
      let floor = bottom && bottom.height > 0 ? bottom.top : h;
      if (sheet && side && side.height > 0) floor = Math.min(floor, side.top);
      setViewInsets({
        left: !sheet && side && side.width > 0 ? side.right : 0,
        right: insp && insp.width > 0 && !sheet ? w - insp.left : 0,
        top: top && top.height > 0 ? top.bottom : 0,
        bottom: h - floor,
      });
    };
    measure();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    const bar = refs.shell.current?.querySelector(":scope > footer");
    for (const el of [refs.top.current, refs.side.current, refs.inspector.current, bar]) if (el) ro?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  });
}

/** T-155 (VN-ACC-003): the themes the menu offers, in order. */
const THEMES: readonly [Prefs["theme"], string][] = [
  ["dark", "Dark"],
  ["light", "Light"],
  ["contrast", "High contrast"],
];

/** T-154 (VN-PRF-005): the bottom sheet's heights on a phone. */
export type Snap = "peek" | "half" | "full";
const SNAPS: readonly Snap[] = ["peek", "half", "full"];

/**
 * The sheet's drag handle: a drag resizes the sheet and snaps it to the nearest of peek, half and full on release;
 * a tap steps up (full wraps to peek); Arrow Up and Down step by keyboard.
 */
function SheetHandle({
  sheet,
  snap,
  onSnap,
}: {
  sheet: RefObject<HTMLElement | null>;
  snap: Snap;
  onSnap(s: Snap): void;
}) {
  const drag = useRef<{ id: number; y: number; h: number; moved: boolean } | null>(null);
  const step = (d: number) => {
    const i = SNAPS.indexOf(snap) + d;
    if (i >= 0 && i < SNAPS.length) onSnap(SNAPS[i]!);
  };
  return (
    <button
      type="button"
      className={styles.handle}
      aria-label="Sheet size"
      aria-description="Drag, or Arrow Up and Down"
      data-snap={snap}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          e.stopPropagation();
          step(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
      onClick={() => {
        if (drag.current?.moved) return;
        onSnap(SNAPS[(SNAPS.indexOf(snap) + 1) % SNAPS.length]!);
      }}
      onPointerDown={(e) => {
        const el = sheet.current;
        if (!el) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { id: e.pointerId, y: e.clientY, h: el.getBoundingClientRect().height, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        const el = sheet.current;
        if (!d || d.id !== e.pointerId || !el) return;
        if (Math.abs(e.clientY - d.y) > 4) d.moved = true;
        if (d.moved) el.style.height = `${Math.max(48, d.h - (e.clientY - d.y))}px`;
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        const el = sheet.current;
        if (!d || d.id !== e.pointerId || !el) return;
        if (d.moved) {
          // the heights the three snaps would give, measured from the area the sheet sits in
          const h = el.getBoundingClientRect().height;
          const area = el.parentElement?.querySelector<HTMLElement>(":scope > header")?.getBoundingClientRect();
          const footer = el.parentElement?.querySelector<HTMLElement>(":scope > footer")?.getBoundingClientRect();
          const room = (footer?.top ?? innerHeight) - (area?.bottom ?? 0);
          const heights = [PEEK_PX(), room / 2, room];
          let best = 0;
          for (let i = 1; i < heights.length; i++)
            if (Math.abs(heights[i]! - h) < Math.abs(heights[best]! - h)) best = i;
          el.style.height = "";
          onSnap(SNAPS[best]!);
        }
        setTimeout(() => (drag.current = null));
      }}
      onPointerCancel={() => {
        if (sheet.current) sheet.current.style.height = "";
        drag.current = null;
      }}
    />
  );
}

/** The peek height in px: 8rem at the root font size. */
const PEEK_PX = (): number => 8 * parseFloat(getComputedStyle(document.documentElement).fontSize || "16");

export function Shell() {
  // VN-GEN-008: preferences in localStorage, read once per page load; the sky settings follow them both ways
  const [prefsStore] = useState(createPrefsStore);
  const prefs = useStore(prefsStore, (s) => s.prefs);
  useEffect(() => bindSkyPrefs(viewStore, prefsStore), [prefsStore]);
  // VN-PRF-003: the quality tier from the setting or the device
  useEffect(() => bindQualityPrefs(viewStore, prefsStore, getDevice().info), [prefsStore]);
  const [autoTier] = useState(() => chooseTier(getDevice().info));
  // VN-ACC-004, VN-GEN-011: without WebGL 2, a plain view with the objects' distances instead of the 3D view
  const [webgl2] = useState(() => getDevice().webgl2);
  // VN-PRF-005: on a narrow screen the panel is a bottom sheet, closed at first so the view shows
  const [panelOpen, setPanelOpen] = useState(() => !narrow());
  // T-154 (VN-PRF-005): on a phone the sheet snaps to peek, half or full height, and the search opens from an icon
  const [snap, setSnap] = useState<Snap>("half");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [walkOpen, setWalkOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [challengeOpen, setChallengeOpen] = useState(false);
  const [soundOpen, setSoundOpen] = useState(false);
  const [soundAsked, setSoundAsked] = useState(false); // nothing can play before the dialog was opened once
  // VN-SCL-006: the "How vast is it?" tour
  const [tourOpen, setTourOpen] = useState(false);
  // T-249 (VN-SCN-016): the ground view and where it stands; this tab only, never stored or shared
  const [ground, setGround] = useState<Observer | null>(testParams.ground ?? null);
  const [groundPlace, setGroundPlace] = useState<Observer>(testParams.ground ?? NEW_YORK);
  const selection = useView((s) => s.selection);
  const spaceWeather = useView((s) => s.layers.spaceweather);
  const dsn = useView((s) => s.layers.dsn);
  const hazard = useView((s) => s.layers.hazard);
  const lightSphere = useView((s) => s.layers.lightsphere);
  const belt = useView((s) => s.layers.smallbodies); // T-231 (VN-INF-020)
  const beyond = useView((s) => s.layers.beyond); // T-284, T-285, T-291
  const currentSheet = useView((s) => s.layers.currentsheet); // T-288
  const isNarrow = useNarrow();
  // VN-UI-011: ambient mode hides the bars and panels (Shell.module.css) and leaves the cards and dialogs out
  const ambient = useView((s) => s.ambient);
  useEffect(() => {
    if (testParams.ambient && webgl2) viewStore.getState().setAmbient(true);
  }, [webgl2]);
  const ambientFrom = useRef<Element | null>(null); // the menu's button, which gets the focus back
  useEffect(() => {
    if (!ambient && ambientFrom.current instanceof HTMLElement) ambientFrom.current.focus();
  }, [ambient]);
  // VN-UI-001 (T-151): the inspector opens on a selection or a data layer, and ✕ or Escape closes it until the next
  const [inspectorClosed, setInspectorClosed] = useState(false);
  const targetSeq = useView((s) => s.targetSeq); // choosing the selected object again counts too
  useEffect(
    () => setInspectorClosed(false),
    [selection, targetSeq, spaceWeather, dsn, hazard, lightSphere, belt, beyond, currentSheet],
  );
  const inspectorOpen =
    !ambient &&
    !inspectorClosed &&
    (selection !== null || spaceWeather || dsn || hazard || lightSphere || belt || beyond || currentSheet);
  const topRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  useViewInsets({ top: topRef, side: sideRef, inspector: inspectorRef, shell: shellRef });

  // VN-ACC-001: app shortcuts (the camera's keys are in the scene's Controls).
  useShortcuts({
    search: () => {
      if (narrow()) {
        setSearchOpen(true);
        return;
      }
      setPanelOpen(true);
      document.getElementById(OBJECT_SEARCH_ID)?.focus();
    },
    togglePlay: () => viewStore.getState().togglePlay(),
    now: () => viewStore.getState().now(),
    follow: () => {
      const id = viewStore.getState().selection;
      if (id !== null) viewStore.getState().setTarget(id);
    },
    help: () => setHelpOpen(true),
  });

  // T-154: the search opened from its icon takes the focus
  useEffect(() => {
    if (searchOpen) document.getElementById(OBJECT_SEARCH_ID)?.focus();
  }, [searchOpen]);
  const shareApi = useShare();
  /** VN-CAT-003: choosing selects and flies to; on a phone the sheet drops to peek so the target shows (T-154). */
  const choose = (id: number) => {
    chooseObject(id);
    if (narrow()) {
      setSnap("peek");
      setSearchOpen(false);
    }
  };

  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
  }, [prefs.theme]);
  useEffect(() => {
    // VN-ACC-003: large text scales every rem in the interface
    document.documentElement.dataset.text = prefs.largeText ? "large" : "normal";
  }, [prefs.largeText]);

  const update = (next: Prefs) => prefsStore.getState().update(next);
  // VN-CAT-003 (D-028): each query change brings the matching objects into view in the side panel
  useEffect(() => {
    if (query !== "") document.getElementById(OBJECT_LIST_ID)?.scrollIntoView?.({ block: "start" });
  }, [query]);

  const inspector = (
    <Inspector
      selection={selection}
      units={prefs.units}
      onUnits={(units) => update({ ...prefs, units })}
      spaceWeather={spaceWeather}
      dsn={dsn}
      hazard={hazard}
      lightSphere={lightSphere}
      belt={belt}
      beyond={beyond}
      currentSheet={currentSheet}
      onClose={() => setInspectorClosed(true)}
    />
  );

  return (
    <div ref={shellRef} className={styles.shell} data-ambient={ambient || undefined}>
      {/* T-153 (VN-ACC-001): skip links, shown when focused */}
      <nav className={styles.skip} aria-label="Skip links">
        <a href={`#${webgl2 ? VIEW_ID : OBJECT_LIST_ID}`} onClick={skipTo(webgl2 ? VIEW_ID : OBJECT_LIST_ID)}>
          Skip to the view
        </a>
        <a href={`#${TIME_BAR_ID}`} onClick={skipTo(TIME_BAR_ID)}>
          Skip to the time bar
        </a>
      </nav>
      {webgl2 ? (
        <DescribedView id={VIEW_ID} className={styles.view}>
          <SceneView />
        </DescribedView>
      ) : (
        <Fallback objects={FALLBACK_OBJECTS} units={prefs.units} onChoose={(id) => viewStore.getState().select(id)} />
      )}
      <Announcements />
      {soundAsked && (
        <Suspense fallback={null}>
          {/* T-280 (VN-ACC-005) */}
          <SpokenSelection units={prefs.units} />
        </Suspense>
      )}

      <header ref={topRef} className={styles.top}>
        <button
          type="button"
          aria-label="Side panel"
          aria-expanded={panelOpen}
          aria-controls="side-panel"
          onClick={() => {
            if (!panelOpen) setSnap("half");
            setPanelOpen((o) => !o);
          }}
        >
          ☰
        </button>
        <span className={styles.title}>Vastness</span>
        <LoadingIndicator />
        {isNarrow && !searchOpen && (
          <button type="button" aria-label="Search" className={styles.searchIcon} onClick={() => setSearchOpen(true)}>
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
              <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M12.6 12.6 17 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        )}
        {(!isNarrow || searchOpen) && (
          <div
            className={isNarrow ? styles.searchOverlay : styles.search}
            onBlur={(e) => {
              if (isNarrow && query === "" && !e.currentTarget.contains(e.relatedTarget)) setSearchOpen(false);
            }}
          >
            <ObjectSearch
              objects={CATALOG.objects}
              order={OBJECT_ORDER}
              query={query}
              onQuery={(q) => {
                setQuery(q);
                if (q !== "" && !isNarrow) setPanelOpen(true);
              }}
              onChoose={choose}
            />
            {isNarrow && (
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setQuery("");
                  setSearchOpen(false);
                }}
              >
                ✕
              </button>
            )}
          </div>
        )}
        <ScaleSelect className={styles.scale} />
        <LayersButton
          quality={prefs.quality}
          autoTier={autoTier}
          onQuality={(quality) => update({ ...prefs, quality })}
        />
        {webgl2 && !isNarrow && (
          <button type="button" aria-pressed={tourOpen} onClick={() => setTourOpen(true)}>
            How vast is it?
          </button>
        )}
        {!isNarrow && <Share />}
        {isNarrow && (
          <span className={styles.shareNote}>
            <ShareResult state={shareApi.state} reset={shareApi.reset} />
          </span>
        )}
        {soundAsked && (
          <Suspense fallback={null}>
            <StopSound className={styles.stopSound} />
          </Suspense>
        )}
        <MenuButton label="Menu" icon="⋮" className={styles.menuWrap} menuClassName={styles.menu}>
          {(api) => (
            <>
              {isNarrow && webgl2 && (
                <li role="none">
                  <button type="button" role="menuitem" onClick={api.choose(() => setTourOpen(true))}>
                    How vast is it?
                  </button>
                </li>
              )}
              {isNarrow && (
                <li role="none">
                  <button type="button" role="menuitem" onClick={api.choose(() => void shareApi.share())}>
                    Share
                  </button>
                </li>
              )}
              {webgl2 && (
                <li role="none">
                  {/* T-260 (VN-WEB-006): picture and time-lapse */}
                  <button type="button" role="menuitem" onClick={api.choose(() => setExportOpen(true))}>
                    Export picture or video
                  </button>
                </li>
              )}
              {/* T-155 (VN-ACC-003): the theme as a radio group */}
              <li role="none">
                <ul role="group" aria-label="Theme" className={styles.menuGroup}>
                  {THEMES.map(([theme, name]) => (
                    <li role="none" key={theme}>
                      <button
                        type="button"
                        role="menuitemradio"
                        aria-checked={prefs.theme === theme}
                        onClick={api.choose(() => update({ ...prefs, theme }))}
                      >
                        {name}
                      </button>
                    </li>
                  ))}
                </ul>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={prefs.largeText}
                  onClick={api.choose(() => update({ ...prefs, largeText: !prefs.largeText }))}
                >
                  Large text
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" onClick={api.choose(() => prefsStore.getState().reset())}>
                  Reset preferences
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" onClick={api.choose(() => setGround(groundPlace))}>
                  Sky from the ground
                </button>
              </li>
              <li role="none">
                {/* T-253 (VN-UI-009): walk the solar system to scale with the phone's GPS */}
                <button type="button" role="menuitem" onClick={api.choose(() => setWalkOpen(true))}>
                  Solar-system walk
                </button>
              </li>
              <li role="none">
                {/* T-279 (VN-UI-010): resonances as rhythm, the solar wind as a tone */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={api.choose(() => {
                    setSoundAsked(true);
                    setSoundOpen(true);
                  })}
                >
                  Sound
                </button>
              </li>
              {webgl2 && (
                <li role="none">
                  {/* T-281 (VN-UI-011): no interface, a slow camera */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={api.choose(() => {
                      setTourOpen(false);
                      setGround(null);
                      ambientFrom.current = document.activeElement;
                      viewStore.getState().setAmbient(true);
                    })}
                  >
                    Ambient mode
                  </button>
                </li>
              )}
              <li role="none">
                {/* T-261 (VN-WEB-009): the planets' distances on paper, to scale */}
                <button type="button" role="menuitem" onClick={api.choose(() => setPosterOpen(true))}>
                  Printable scale strip
                </button>
              </li>
              <li role="none">
                {/* T-274 (VN-WEB-008): a question and its answer test in a link */}
                <button type="button" role="menuitem" onClick={api.choose(() => setChallengeOpen(true))}>
                  Make a challenge
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" onClick={api.choose(() => setGuideOpen(true))}>
                  User guide
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" onClick={api.choose(() => setHelpOpen(true))}>
                  Keyboard shortcuts
                </button>
              </li>
              <li role="none">
                <button type="button" role="menuitem" onClick={api.choose(() => setAboutOpen(true))}>
                  About Vastness
                </button>
              </li>
            </>
          )}
        </MenuButton>
      </header>

      {!isNarrow && inspectorOpen && (
        <div ref={inspectorRef} className={styles.inspector}>
          {inspector}
        </div>
      )}

      <aside
        ref={sideRef}
        id="side-panel"
        className={styles.side}
        aria-label="Side panel"
        hidden={!panelOpen}
        data-snap={isNarrow ? snap : undefined}
      >
        {isNarrow && <SheetHandle sheet={sideRef} snap={snap} onSnap={setSnap} />}
        {isNarrow && inspectorOpen && inspector}
        <Section title="Views">
          <ul className={styles.objects}>
            {PRESETS.map((p) => (
              <li key={p.id}>
                {/* VN-CAM-005: a preset places the camera at once and follows its centre */}
                <button type="button" onClick={() => viewStore.getState().setCamera(presetCamera(p.id))}>
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
          <FamousViews className={styles.objects} noteClassName={styles.note} />
        </Section>
        <Section title="Objects">
          <ObjectList
            objects={CATALOG.objects}
            order={OBJECT_ORDER}
            query={query}
            selection={selection}
            onChoose={choose}
            all={CATALOG_BY_ID}
            openGroups={prefs.openGroups}
            onOpenGroups={(openGroups) => update({ ...prefs, openGroups })}
          />
        </Section>
      </aside>

      {webgl2 && (
        <div className={styles.overlay}>
          <SmallBodyNote className={styles.note} />
          <TopoLegend className={styles.note} />
          <ScaleNote className={styles.note} />
          <EmptinessMeter />
          <ScaleBar />
        </div>
      )}

      <TimeBar
        className={styles.bottom}
        zone={prefs.zone}
        onZone={(zone) => update({ ...prefs, zone })}
        compact={isNarrow}
      >
        <SelectionTimeline />
      </TimeBar>

      {!ambient && !prefs.welcomed && (
        <Welcome
          onTour={
            webgl2
              ? () => {
                  update({ ...prefs, welcomed: true });
                  setTourOpen(true);
                }
              : undefined
          }
          onClose={() => update({ ...prefs, welcomed: true })}
        />
      )}
      {!ambient && !tourOpen && <ChallengePanel />}
      {ambient && (
        <Suspense fallback={null}>
          <Ambient units={prefs.units} onLeave={() => viewStore.getState().setAmbient(false)} />
        </Suspense>
      )}
      {tourOpen && <HowVastTour store={viewStore} onClose={() => setTourOpen(false)} />}
      {testParams.stats && <StatsOverlay />}
      {aboutOpen && <About onClose={() => setAboutOpen(false)} />}
      {ground && (
        <GroundView
          observer={ground}
          onObserver={(o) => {
            setGround(o);
            setGroundPlace(o);
          }}
          onClose={() => setGround(null)}
        />
      )}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {exportOpen && <Export onClose={() => setExportOpen(false)} />}
      {walkOpen && <Walk onClose={() => setWalkOpen(false)} />}
      {soundOpen && (
        <Suspense fallback={null}>
          <SoundDialog onClose={() => setSoundOpen(false)} />
        </Suspense>
      )}
      {posterOpen && <Poster onClose={() => setPosterOpen(false)} />}
      {challengeOpen && <ChallengeMaker onClose={() => setChallengeOpen(false)} />}
      {guideOpen && (
        <Suspense fallback={null}>
          <UserGuide onClose={() => setGuideOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
