import { PATH_CENTRES, primaryOf } from "../../core/pathframe";
import { CATALOG_BY_ID } from "../catalog";
import { useView, viewStore } from "../store/view";

// VN-SCN-014, VN-SCN-015 (T-226): under Trails, the body the paths are seen from (none: as they are, about the Sun)
// and whether they turn with it, so its line to its primary stays put.

const nameOf = (id: number): string => CATALOG_BY_ID.get(id)?.name ?? String(id);

export function PathFrameControl({ className }: { className?: string | undefined }) {
  const pf = useView((s) => s.pathFrame);
  const set = viewStore.getState().setPathFrame;
  const centre = pf.centre;
  return (
    <>
      <label className={className}>
        <span>Paths seen from</span>{" "}
        <select
          aria-label="Paths seen from"
          value={centre === null ? "" : String(centre)}
          onChange={(e) =>
            set({ centre: e.target.value === "" ? null : Number(e.target.value), rotating: pf.rotating })
          }
        >
          <option value="">The Sun (as they are)</option>
          {PATH_CENTRES.map((id) => (
            <option key={id} value={String(id)}>
              {nameOf(id)}
            </option>
          ))}
        </select>
      </label>
      {centre !== null && (
        <label className={className}>
          <input type="checkbox" checked={pf.rotating} onChange={(e) => set({ centre, rotating: e.target.checked })} />{" "}
          <span>
            Turn with the {nameOf(primaryOf(centre))}-{nameOf(centre)} line
          </span>
        </label>
      )}
    </>
  );
}
