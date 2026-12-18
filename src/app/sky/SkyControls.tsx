import { DEEP_YEARS_MAX } from "../../core/sky/propermotion";
import { useView, viewStore, type SkySettings } from "../store/view";

// VN-SCN-005, VN-SCN-007: the sky and Sun settings: star and Milky Way brightness (dimmable down to off) and the
// Sun's glow brightness and size. VN-SCN-023: the deep-time slider moves the stars by their own motions up to
// 100,000 years from the simulation time, the constellation figures with them.

const YEARS = new Intl.NumberFormat("en-US");

/** "today", "2,500 years ago", "1 year from now". */
export function deepLabel(years: number): string {
  if (years === 0) return "today";
  const n = Math.abs(years);
  return `${YEARS.format(n)} year${n === 1 ? "" : "s"} ${years < 0 ? "ago" : "from now"}`;
}

const SLIDERS: readonly { key: keyof SkySettings; label: string; min: number; max: number; step: number }[] = [
  { key: "stars", label: "Star brightness", min: 0, max: 1, step: 0.05 },
  { key: "milkyway", label: "Milky Way brightness", min: 0, max: 1, step: 0.05 },
  { key: "glow", label: "Sun glow brightness", min: 0, max: 2, step: 0.05 },
  { key: "glowSize", label: "Sun glow size", min: 0.25, max: 4, step: 0.25 },
];

export function SkyControls({ className }: { className?: string | undefined }) {
  const sky = useView((s) => s.sky);
  const deep = useView((s) => s.deepYears);
  return (
    <ul className={className}>
      <li>
        <label>
          <span>Star epoch</span>{" "}
          <input
            type="range"
            aria-label="Star epoch, years from now"
            min={-DEEP_YEARS_MAX}
            max={DEEP_YEARS_MAX}
            step={500}
            value={deep}
            onChange={(e) => viewStore.getState().setDeepYears(Number(e.target.value))}
          />{" "}
          <output>{deepLabel(deep)}</output>
        </label>{" "}
        <button
          type="button"
          aria-label="Stars to today"
          disabled={deep === 0}
          onClick={() => viewStore.getState().setDeepYears(0)}
        >
          Today
        </button>
      </li>
      {SLIDERS.map((s) => (
        <li key={s.key}>
          <label>
            <span>{s.label}</span>{" "}
            <input
              type="range"
              aria-label={s.label}
              min={s.min}
              max={s.max}
              step={s.step}
              value={sky[s.key]}
              onChange={(e) => viewStore.getState().setSky({ [s.key]: Number(e.target.value) })}
            />{" "}
            {/* T-152: the value beside its slider */}
            <output>{sky[s.key]}</output>
          </label>
        </li>
      ))}
    </ul>
  );
}
