import { lazy, type RefObject, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { PRESETS, presetCamera } from "../../core/camera/presets";
import { TRAIL_RANGES_DAYS, TRAIL_WHOLE } from "../../core/trails/sample";
import { DRAWN_BODIES } from "../../scene/bodies/positions";
import { CATALOG } from "../catalog";
import { OBJECT_LIST_ID, OBJECT_SEARCH_ID, ObjectList, ObjectSearch } from "../objects/ObjectList";
import { Announcements, DescribedView } from "../a11y/Announcements";
import { HelpDialog } from "../keys/HelpDialog";
import { useShortcuts } from "../keys/useShortcuts";
import { SceneView } from "../../scene/SceneView";
import { About } from "../about/About";
import { LoadingIndicator } from "../assets/LoadingIndicator";
import { Inspector } from "../inspector/Inspector";
import { setViewInsets } from "../../scene/camera/insets";
import { PulseControl } from "../scale/PulseControl";
import { ScaleBar } from "../scale/ScaleBar";
import { SmallBodyNote } from "../scale/SmallBodyNote";
import { TopoLegend } from "../scale/TopoLegend";
import { LayerSwitches, ScaleNote, ScaleSelect } from "../scale/ScaleControls";
import { Share } from "../share/Share";
import { SkyControls } from "../sky/SkyControls";
import { chooseTier } from "../../core/quality";
import { getDevice } from "../device";
import { Fallback } from "../fallback/Fallback";
import { QualitySelect } from "../settings/QualitySelect";
import { bindQualityPrefs, bindSkyPrefs, createPrefsStore, type Prefs } from "../settings/prefs";
import { StatsOverlay } from "../stats/StatsOverlay";
import { useView, viewStore } from "../store/view";
import { testParams } from "../testparams";
import { MenuButton } from "./MenuButton";
import { Section } from "../ui/Section";
import styles from "./Shell.module.css";
import { SelectionTimeline } from "../time/Timeline";
import { TimeBar } from "../time/TimeBar";
import { HowVastTour } from "../tour/Tour";
import { Welcome } from "../welcome/Welcome";

// VN-DOC-004: the user guide loads only when opened
const UserGuide = lazy(() => import("../help/UserGuide"));

// VN-UI-001: full-window 3D view under a top bar (search, time, scale mode, menu), a collapsible side panel
// (object list, info panel) and a bottom time bar. Choosing an object selects it and flies the camera to it
// (VN-CAM-002); the info panel shows its read-outs (VN-INF-001). Scale mode and layers: VN-SCL-001, VN-SCL-002.
/** The Sun, planets and Moon in the order they are listed (from the Sun outwards). */
const OBJECT_ORDER = DRAWN_BODIES.map((b) => b.horizonsId);
/** VN-ACC-004: every catalog object for the fallback table: the bodies in OBJECT_ORDER, then the rest as listed. */
const FALLBACK_OBJECTS = [
  ...OBJECT_ORDER.flatMap((id) => CATALOG.objects.filter((o) => o.id === id)),
  ...CATALOG.objects.filter((o) => !(OBJECT_ORDER as readonly number[]).includes(o.id)),
];

const rangeLabel = (d: number): string =>
  d === TRAIL_WHOLE ? "Whole coverage" : d >= 365 ? `${d / 365} year${d === 365 ? "" : "s"}` : `${d} days`;

/** VN-CAT-003, VN-CAM-002: choosing an object selects it and flies the camera there. */
function chooseObject(id: number): void {
  viewStore.getState().select(id);
  viewStore.getState().setTarget(id);
}

/** VN-CAT-004: how far back and ahead spacecraft trails reach. */
function TrailRangeSelect() {
  const days = useView((s) => s.trailDays);
  return (
    <label>
      Back and ahead{" "}
      <select
        aria-label="Trail range"
        value={String(days)}
        onChange={(e) => viewStore.getState().setTrailDays(Number(e.target.value))}
      >
        {TRAIL_RANGES_DAYS.map((d) => (
          <option key={d} value={String(d)}>
            {rangeLabel(d)}
          </option>
        ))}
      </select>
    </label>
  );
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
function useViewInsets(refs: {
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
  const [query, setQuery] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // VN-SCL-006: the "How vast is it?" tour
  const [tourOpen, setTourOpen] = useState(false);
  const selection = useView((s) => s.selection);
  const spaceWeather = useView((s) => s.layers.spaceweather);
  const dsn = useView((s) => s.layers.dsn);
  const hazard = useView((s) => s.layers.hazard);
  const isNarrow = useNarrow();
  // VN-UI-001 (T-151): the inspector opens on a selection or a data layer, and ✕ or Escape closes it until the next
  const [inspectorClosed, setInspectorClosed] = useState(false);
  const targetSeq = useView((s) => s.targetSeq); // choosing the selected object again counts too
  useEffect(() => setInspectorClosed(false), [selection, targetSeq, spaceWeather, dsn, hazard]);
  const inspectorOpen = !inspectorClosed && (selection !== null || spaceWeather || dsn || hazard);
  const topRef = useRef<HTMLElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  useViewInsets({ top: topRef, side: sideRef, inspector: inspectorRef, shell: shellRef });

  // VN-ACC-001: app shortcuts (the camera's keys are in the scene's Controls).
  useShortcuts({
    search: () => {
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
      onClose={() => setInspectorClosed(true)}
    />
  );

  return (
    <div ref={shellRef} className={styles.shell}>
      {webgl2 ? (
        <DescribedView className={styles.view}>
          <SceneView />
        </DescribedView>
      ) : (
        <Fallback objects={FALLBACK_OBJECTS} units={prefs.units} onChoose={(id) => viewStore.getState().select(id)} />
      )}
      <Announcements />

      <header ref={topRef} className={styles.top}>
        <button
          type="button"
          aria-label="Side panel"
          aria-expanded={panelOpen}
          aria-controls="side-panel"
          onClick={() => setPanelOpen((o) => !o)}
        >
          ☰
        </button>
        <span className={styles.title}>Vastness</span>
        <LoadingIndicator />
        <ObjectSearch
          className={styles.search}
          objects={CATALOG.objects}
          order={OBJECT_ORDER}
          query={query}
          onQuery={(q) => {
            setQuery(q);
            if (q !== "") setPanelOpen(true);
          }}
          onChoose={chooseObject}
        />
        <ScaleSelect className={styles.scale} />
        {webgl2 && (
          <button type="button" aria-pressed={tourOpen} onClick={() => setTourOpen(true)}>
            How vast is it?
          </button>
        )}
        <Share />
        <MenuButton label="Menu" icon="⋮" className={styles.menuWrap} menuClassName={styles.menu}>
          {(api) => (
            <>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  onClick={api.choose(() => update({ ...prefs, theme: prefs.theme === "light" ? "dark" : "light" }))}
                >
                  {prefs.theme === "light" ? "Dark theme" : "Light theme"}
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={prefs.theme === "contrast"}
                  onClick={api.choose(() =>
                    update({ ...prefs, theme: prefs.theme === "contrast" ? "dark" : "contrast" }),
                  )}
                >
                  High contrast
                </button>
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

      <aside ref={sideRef} id="side-panel" className={styles.side} aria-label="Side panel" hidden={!panelOpen}>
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
        </Section>
        <Section title="Objects">
          <ObjectList
            objects={CATALOG.objects}
            order={OBJECT_ORDER}
            query={query}
            selection={selection}
            onChoose={chooseObject}
          />
        </Section>
        <Section title="Layers">
          <LayerSwitches className={styles.objects} />
        </Section>
        <Section title="Sky">
          <SkyControls className={styles.objects} />
        </Section>
        <Section title="Quality">
          <QualitySelect
            value={prefs.quality}
            autoTier={autoTier}
            onChange={(quality) => update({ ...prefs, quality })}
          />
        </Section>
        <Section title="Light pulse">
          <PulseControl />
        </Section>
        <Section title="Trails">
          <TrailRangeSelect />
        </Section>
      </aside>

      {webgl2 && (
        <div className={styles.overlay}>
          <SmallBodyNote className={styles.note} />
          <TopoLegend className={styles.note} />
          <ScaleNote className={styles.note} />
          <ScaleBar />
        </div>
      )}

      <TimeBar className={styles.bottom} zone={prefs.zone} onZone={(zone) => update({ ...prefs, zone })}>
        <SelectionTimeline />
      </TimeBar>

      {!prefs.welcomed && (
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
      {tourOpen && <HowVastTour store={viewStore} onClose={() => setTourOpen(false)} />}
      {testParams.stats && <StatsOverlay />}
      {aboutOpen && <About onClose={() => setAboutOpen(false)} />}
      {helpOpen && <HelpDialog onClose={() => setHelpOpen(false)} />}
      {guideOpen && (
        <Suspense fallback={null}>
          <UserGuide onClose={() => setGuideOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
