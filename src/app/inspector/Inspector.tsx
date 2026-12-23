import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { BODIES } from "../../core/constants";
import type { DistanceUnit } from "../../core/readouts";
import { CATALOG_BY_ID } from "../catalog";
import { DsnPanel } from "../info/DsnPanel";
import { EventsPanel } from "../info/EventsPanel";
import { HazardPanel } from "../info/HazardPanel";
import { InfoPanel } from "../info/InfoPanel";
import { BeltPanel } from "../info/BeltPanel";
import { BeyondPanel } from "../info/BeyondPanel";
import { CurrentSheetPanel } from "../info/CurrentSheetPanel";
import { LightSpherePanel } from "../info/LightSpherePanel";
import { SpaceWeatherPanel } from "../info/SpaceWeatherPanel";
import { Tabs, type Tab } from "../ui/Tabs";
import styles from "./Inspector.module.css";

// VN-UI-001, VN-INF-001, VN-ACC-002 (T-151): the inspector: what the chosen object is, in its own panel (right on a
// desktop, the first thing in the sheet on a phone). Its header names the object and closes the panel (✕, or Escape
// while focus is inside it). Space weather, the Deep Space Network and the impact hazard (and the light sphere, VN-SCN-013, and the asteroid belt, VN-INF-020) are tabs beside Info while
// their layer is on; a tab that appears is selected, and a new selection goes back to Info. Events (VN-INF-021, T-246)
// is always the second tab.

export interface InspectorProps {
  selection: number | null;
  units: DistanceUnit;
  onUnits(units: DistanceUnit): void;
  spaceWeather: boolean;
  dsn: boolean;
  hazard: boolean;
  /** VN-SCN-013 */
  lightSphere?: boolean;
  /** VN-INF-020: the asteroid belt's histogram while the small-body layer is on */
  belt?: boolean;
  /** VN-SCN-028, VN-SCN-029, VN-SCL-009 */
  beyond?: boolean;
  /** VN-SCN-031 */
  currentSheet?: boolean;
  onClose(): void;
  className?: string | undefined;
}

const nameOf = (id: number): string | undefined => CATALOG_BY_ID.get(id)?.name ?? BODIES[id as 10]?.name;

export function Inspector({
  selection,
  units,
  onUnits,
  spaceWeather,
  dsn,
  hazard,
  lightSphere = false,
  belt = false,
  beyond = false,
  currentSheet = false,
  onClose,
  className,
}: InspectorProps) {
  const tabs: Tab[] = [
    {
      id: "info",
      label: "Info",
      panel: (
        <section aria-label="Info">
          <InfoPanel selection={selection} units={units} onUnits={onUnits} named={false} />
        </section>
      ),
    },
    {
      id: "events",
      label: "Events",
      panel: (
        <section aria-label="Events finder">
          <EventsPanel />
        </section>
      ),
    },
  ];
  if (spaceWeather)
    tabs.push({
      id: "spaceweather",
      label: "Space weather",
      panel: (
        <section aria-label="Space weather">
          <SpaceWeatherPanel />
        </section>
      ),
    });
  if (dsn)
    tabs.push({
      id: "dsn",
      label: "DSN",
      panel: (
        <section aria-label="Deep Space Network">
          <DsnPanel />
        </section>
      ),
    });
  if (hazard)
    tabs.push({
      id: "hazard",
      label: "Impact hazard",
      panel: (
        <section aria-label="Impact hazard">
          <HazardPanel />
        </section>
      ),
    });
  if (lightSphere)
    tabs.push({
      id: "lightsphere",
      label: "Light sphere",
      panel: (
        <section aria-label="Light sphere">
          <LightSpherePanel />
        </section>
      ),
    });

  if (belt)
    tabs.push({
      id: "belt",
      label: "Asteroid belt",
      panel: (
        <section aria-label="Asteroid belt">
          <BeltPanel />
        </section>
      ),
    });

  if (beyond)
    tabs.push({
      id: "beyond",
      label: "Beyond",
      panel: (
        <section aria-label="Beyond the solar system">
          <BeyondPanel />
        </section>
      ),
    });

  if (currentSheet)
    tabs.push({
      id: "currentsheet",
      label: "Magnetic sheet",
      panel: (
        <section aria-label="Sun's magnetic sheet">
          <CurrentSheetPanel />
        </section>
      ),
    });

  // opened by a data layer with nothing selected: that layer's tab; otherwise Info
  const [tab, setTab] = useState(() => (selection === null ? (tabs[tabs.length - 1]?.id ?? "info") : "info"));
  const seen = useRef<string[]>(tabs.map((t) => t.id));
  const ids = tabs.map((t) => t.id).join(",");
  useEffect(() => {
    const now = ids.split(",");
    const added = now.find((id) => !seen.current.includes(id));
    seen.current = now;
    if (added) setTab(added);
  }, [ids]);
  const shownFor = useRef(selection);
  useEffect(() => {
    if (shownFor.current === selection) return;
    shownFor.current = selection;
    setTab("info");
  }, [selection]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault(); // the camera keeps its follow
    e.stopPropagation();
    onClose();
  };

  const title = selection === null ? "Live data" : (nameOf(selection) ?? "Live data");
  return (
    <aside id="inspector" aria-label="Inspector" className={[styles.inspector, className].join(" ")} onKeyDown={onKey}>
      <div className={styles.head}>
        <h2 className={styles.title}>{title}</h2>
        <button type="button" className={styles.close} aria-label="Close inspector" onClick={onClose}>
          <span aria-hidden="true">✕</span>
        </button>
      </div>
      <Tabs label="Inspector sections" tabs={tabs} selected={tab} onSelect={setTab} className={styles.tabs} />
    </aside>
  );
}
