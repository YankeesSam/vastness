import topo from "../../../data/topo.json";
import { BODIES, type BodyId } from "../../core/constants";
import { useView } from "../store/view";

// T-111 (VN-SCN-006): the elevation colours of the body followed (or selected), while the topography layer is on.

interface Entry {
  datum: string;
  ramp: [number, string][];
}

const ENTRIES = topo.bodies as unknown as Record<string, Entry | undefined>;
const km = (m: number): string => `${m < 0 ? "\u2212" : ""}${Number((Math.abs(m) / 1000).toFixed(1))} km`;

export function TopoLegend({ className }: { className?: string | undefined }) {
  const on = useView((s) => s.layers.topography && s.layers.bodies);
  const id = useView((s) => s.following ?? s.selection);
  const e = id === null ? undefined : ENTRIES[id];
  if (!on || !e) return null;
  const lo = e.ramp[0]![0];
  const hi = e.ramp[e.ramp.length - 1]![0];
  const stops = e.ramp.map(([m, c]) => `${c} ${(((m - lo) / (hi - lo)) * 100).toFixed(1)}%`).join(", ");
  return (
    <div className={className} role="note" aria-label="Elevation colours">
      <div style={{ display: "flex", justifyContent: "space-between", gap: "0.75rem" }}>
        <span>{km(lo)}</span>
        <span>
          {BODIES[id as BodyId].name}: height above {e.datum}
        </span>
        <span>{km(hi)}</span>
      </div>
      <div style={{ height: 8, borderRadius: 2, background: `linear-gradient(to right, ${stops})` }} />
    </div>
  );
}
