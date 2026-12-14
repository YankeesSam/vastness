import { useEffect, useState } from "react";
import { famousCamera, offeredViews, type FamousView } from "../../core/camera/famous";
import type { Ephemeris } from "../../core/ephem/ephemeris";
import { loadEphemeris } from "../assets/loader";
import { viewStore } from "../store/view";

// T-247 (VN-TIM-006): famous views in the Views section: each sets the time (paused) and puts the camera where the
// spacecraft was, looking at what it photographed, and says in a sentence what the picture was. Only views whose
// spacecraft the ephemeris holds are offered.

function covers(eph: Ephemeris, id: number, t: number): boolean {
  if (!eph.has(id)) return false;
  const c = eph.coverage(id);
  return c !== null && t >= c.start && t <= c.end;
}

export async function showView(eph: Ephemeris, v: FamousView): Promise<boolean> {
  if (v.craft === null) return false;
  const buf = new Float64Array(6);
  const pos = (id: number, t: number) =>
    id === 10 ? new Float64Array(3) : eph.state(id, t, buf) === "ok" ? buf.slice(0, 3) : null;
  const probe = famousCamera(v, () => new Float64Array(3));
  if (!probe) return false;
  await eph.load(probe.t, [v.craft, v.subject]);
  const r = famousCamera(v, pos);
  if (!r) return false;
  const s = viewStore.getState();
  s.setPaused(true);
  s.setTime(r.t);
  s.setCamera(r.camera);
  return true;
}

export function FamousViews({
  ephemeris,
  className,
  noteClassName,
}: {
  ephemeris?: Promise<Ephemeris>;
  className?: string | undefined;
  noteClassName?: string | undefined;
}) {
  const [eph, setEph] = useState<Ephemeris | null>(null);
  const [shown, setShown] = useState<FamousView | null>(null);
  useEffect(() => {
    let live = true;
    (ephemeris ?? loadEphemeris())
      .then((e) => live && setEph(e))
      .catch(() => {
        // no famous views without the ephemeris
      });
    return () => {
      live = false;
    };
  }, [ephemeris]);
  if (!eph) return null;
  const views = offeredViews((id, t) => covers(eph, id, t));
  if (views.length === 0) return null;
  return (
    <>
      <ul className={className} aria-label="Famous views">
        {views.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => void showView(eph, v).then((ok) => ok && setShown(v))}
              aria-describedby={shown?.id === v.id ? "famous-view-text" : undefined}
            >
              {v.name}
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <p id="famous-view-text" role="status" data-famous={shown.id} className={noteClassName}>
          {shown.text}
        </p>
      )}
    </>
  );
}
