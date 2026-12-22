import { useEffect, useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import { checkChallenge, utcDay, type Challenge, type ChallengeResult } from "../../core/share/challenge";
import { CATALOG_BY_ID } from "../catalog";
import { viewStore, type ViewState } from "../store/view";
import { Panel } from "../ui/Panel";
import styles from "./Challenge.module.css";

// VN-WEB-008 (T-274): the question a link asks, over the view. Check tests the time shown and the selected object in
// this browser; nothing is sent or stored.

export const objectName = (id: number): string => CATALOG_BY_ID.get(id)?.name ?? String(id);

/** What Check says: the answer when right, otherwise what does not match yet. */
export function verdict(c: Challenge, r: ChallengeResult, view: { t: number; selection: number | null }): string {
  if (r.ok) {
    const parts = [
      ...(c.object !== undefined ? [objectName(c.object)] : []),
      ...(c.date !== undefined ? [c.date] : []),
    ];
    return `Correct! The answer: ${parts.join(", ")}.`;
  }
  const parts = [
    ...(r.object === false
      ? [view.selection === null ? "no object is selected" : `it is not ${objectName(view.selection)}`]
      : []),
    ...(r.date === false ? [`it is not ${utcDay(view.t)}`] : []),
  ];
  return `Not yet: ${parts.join(", and ")}.`;
}

export function ChallengePanel({ store = viewStore }: { store?: StoreApi<ViewState> }) {
  const challenge = useStore(store, (s) => s.challenge);
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setAnswer(null), [challenge]);
  if (!challenge) return null;

  const asks = [
    ...(challenge.object !== undefined ? ["select the object"] : []),
    ...(challenge.date !== undefined ? ["set the time"] : []),
  ].join(" and ");
  const check = () => {
    const view = store.getState();
    const r = checkChallenge(challenge, view);
    setAnswer({ ok: r.ok, text: verdict(challenge, r, view) });
  };
  return (
    <Panel title="Challenge" onClose={() => store.getState().setChallenge(null)} className={styles.panel}>
      <p className={styles.question} dir="auto">
        {challenge.question}
      </p>
      <p className={styles.hint}>To answer, {asks}, then press Check.</p>
      <div className={styles.row}>
        <button type="button" onClick={check}>
          Check
        </button>
        <span role="status" data-ok={answer?.ok}>
          {answer?.text ?? ""}
        </span>
      </div>
    </Panel>
  );
}
