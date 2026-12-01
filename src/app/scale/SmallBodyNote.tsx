import meta from "../../../data/smallbodies.json";
import { QUALITY } from "../../core/quality";
import { POPULATIONS } from "../../core/smallbodies/pack";
import { useView } from "../store/view";

// T-105 (VN-EXT-010): says what the point cloud is (Kepler orbits from MPC elements, not Horizons positions) and keys
// its colours, while the layer is on.

export function SmallBodyNote({ className }: { className?: string | undefined }) {
  const on = useView((s) => s.layers.smallbodies);
  const n = useView((s) => Math.min(QUALITY[s.quality].smallBodies, meta.count));
  if (!on) return null;
  return (
    <div className={className} role="note" aria-label="Small bodies">
      {n.toLocaleString("en-GB")} small bodies on fixed orbits from Minor Planet Center elements of {meta.epoch}, not
      Horizons positions; approximate, more so far from that date.
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0 0.75rem" }}>
        {POPULATIONS.map((p) => (
          <span key={p.key}>
            <span aria-hidden="true" style={{ color: p.colour }}>
              ●
            </span>{" "}
            {p.name}
          </span>
        ))}
      </div>
    </div>
  );
}
