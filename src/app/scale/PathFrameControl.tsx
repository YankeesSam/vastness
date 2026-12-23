import { GALAXY, PATH_CENTRES, primaryOf } from "../../core/pathframe";
import { CATALOG_BY_ID } from "../catalog";
import { useView, viewStore } from "../store/view";

// VN-SCN-014, VN-SCN-015 (T-226): under Trails, the body the paths are seen from (none: as they are, about the Sun)
// and whether they turn with it, so its line to its primary stays put. VN-SCN-033 (T-290): or the Galaxy, where the Sun moves and the planets wind
// about its path.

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
          onChange={(e) => {
            const next = e.target.value === "" ? null : Number(e.target.value);
            set({ centre: next, rotating: pf.rotating && next !== GALAXY });
          }}
        >
          <option value="">The Sun (as they are)</option>
          {PATH_CENTRES.map((id) => (
            <option key={id} value={String(id)}>
              {nameOf(id)}
            </option>
          ))}
          <option value={String(GALAXY)}>The Galaxy (the Sun moves)</option>
        </select>
      </label>
      {centre !== null && centre !== GALAXY && (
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
