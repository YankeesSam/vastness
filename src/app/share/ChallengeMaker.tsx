import { useEffect, useRef, useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import { cleanQuestion, encodeChallenge, MAX_DAYS, MAX_QUESTION, utcDay } from "../../core/share/challenge";
import { FRAGMENT_VERSION } from "../../core/share/fragment";
import aboutStyles from "../about/About.module.css";
import { viewStore, type ViewState } from "../store/view";
import styles from "./Challenge.module.css";
import { objectName } from "./ChallengePanel";
import { ShareResult, useShare, type ShareProps } from "./Share";

// VN-WEB-008 (T-274): makes a challenge link from the view: the time shown, the selected object or both are the
// answer. The link leaves the view out, since the view is the answer.

export interface ChallengeMakerProps {
  onClose(): void;
  store?: StoreApi<ViewState>;
  copy?: ShareProps["copy"];
  href?: ShareProps["href"];
}

export function ChallengeMaker({ onClose, store = viewStore, copy, href }: ChallengeMakerProps) {
  const [view] = useState(() => {
    const { t, selection } = store.getState();
    return { day: utcDay(t), selection };
  });
  const [question, setQuestion] = useState("");
  const [askDate, setAskDate] = useState(true);
  const [days, setDays] = useState("30");
  const [askObject, setAskObject] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const daysOk = /^\d{1,5}$/.test(days) && Number(days) <= MAX_DAYS;
  const ready = cleanQuestion(question) !== "" && (askDate || askObject) && (!askDate || daysOk);
  const { state, share, reset } = useShare({
    ...(copy && { copy }),
    ...(href && { href }),
    fragment: () =>
      `v=${FRAGMENT_VERSION}&${encodeChallenge({
        question,
        ...(askDate && { date: view.day, days: Number(days) }),
        ...(askObject && view.selection !== null && { object: view.selection }),
      })}`,
  });

  useEffect(() => {
    const before = document.activeElement;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  return (
    <div className={aboutStyles.backdrop} onClick={onClose}>
      <div
        className={aboutStyles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="challenge-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="challenge-title">Make a challenge</h2>
        <p>
          A link that asks a question; the view as it is now is the answer. The check runs in the browser of whoever
          opens it, and nothing is sent anywhere. The answer can be read in the link by someone who looks for it.
        </p>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) void share();
          }}
        >
          <label className={styles.questionField}>
            Question
            <input
              ref={first}
              type="text"
              maxLength={MAX_QUESTION}
              placeholder="On what day did Voyager 1 cross the heliopause?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </label>
          <fieldset>
            <legend>The answer</legend>
            <div className={styles.row}>
              <label>
                <input type="checkbox" checked={askDate} onChange={(e) => setAskDate(e.target.checked)} /> The date
                shown, {view.day}
              </label>
              <label>
                within{" "}
                <input
                  type="number"
                  aria-label="Days either side that count"
                  min={0}
                  max={MAX_DAYS}
                  step={1}
                  disabled={!askDate}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />{" "}
                days
              </label>
            </div>
            <label>
              <input
                type="checkbox"
                checked={askObject}
                disabled={view.selection === null}
                onChange={(e) => setAskObject(e.target.checked)}
              />{" "}
              {view.selection === null
                ? "The selected object (none is selected)"
                : `The selected object, ${objectName(view.selection)}`}
            </label>
          </fieldset>
          <div className={styles.link}>
            <button type="submit" disabled={!ready}>
              Copy challenge link
            </button>
            <ShareResult state={state} reset={reset} label="Challenge link" />
          </div>
        </form>
        <button type="button" className={aboutStyles.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
