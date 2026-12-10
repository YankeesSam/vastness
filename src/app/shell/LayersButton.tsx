import { TRAIL_RANGES_DAYS, TRAIL_WHOLE } from "../../core/trails/sample";
import type { QualitySetting, QualityTier } from "../../core/quality";
import { PathFrameControl } from "../scale/PathFrameControl";
import { PulseControl } from "../scale/PulseControl";
import { LayerGroups } from "../scale/ScaleControls";
import { QualitySelect } from "../settings/QualitySelect";
import { SkyControls } from "../sky/SkyControls";
import { useView, viewStore } from "../store/view";
import { Popover } from "../ui/Popover";
import { Section } from "../ui/Section";
import { Tabs } from "../ui/Tabs";
import styles from "./LayersButton.module.css";

// VN-UI-003, VN-SCL-001 (T-152): the Layers button in the top bar opens a popover (a sheet on a phone): the layer
// switches in four groups (Draw, Objects, Surfaces, Data) with the trail range under Trails, and a Sky and quality tab
// (sky sliders with their values, quality, the light pulse). Layer state, the URL's l= and the preferences are as
// before; only where the controls live changed (out of the side panel).

const rangeLabel = (d: number): string =>
  d === TRAIL_WHOLE ? "Whole coverage" : d >= 365 ? `${d / 365} year${d === 365 ? "" : "s"}` : `${d} days`;

/** VN-CAT-004: how far back and ahead spacecraft trails reach. */
function TrailRangeSelect() {
  const days = useView((s) => s.trailDays);
  return (
    <label className={styles.sub}>
      <span>Back and ahead</span>{" "}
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

export function LayersButton({
  quality,
  autoTier,
  onQuality,
}: {
  quality: QualitySetting;
  autoTier: QualityTier;
  onQuality(q: QualitySetting): void;
}) {
  return (
    <Popover label="Layers" button="Layers" className={styles.wrap}>
      <Tabs
        label="Layers and sky"
        className={styles.body}
        tabs={[
          {
            id: "layers",
            label: "Layers",
            panel: (
              <div className={styles.groups}>
                <LayerGroups
                  className={styles.group}
                  after={{
                    trails: (
                      <>
                        <TrailRangeSelect />
                        <PathFrameControl className={styles.sub} />
                      </>
                    ),
                  }}
                />
              </div>
            ),
          },
          {
            id: "sky",
            label: "Sky and quality",
            panel: (
              <>
                <Section title="Sky">
                  <SkyControls className={styles.sliders} />
                </Section>
                <Section title="Quality">
                  <QualitySelect value={quality} autoTier={autoTier} onChange={onQuality} />
                </Section>
                <Section title="Light pulse">
                  <PulseControl />
                </Section>
              </>
            ),
          },
        ]}
      />
    </Popover>
  );
}
