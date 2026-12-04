import { Panel } from "../ui/Panel";
import styles from "./Welcome.module.css";

// VN-UI-006 (T-159): the first-launch welcome card: what Vastness is, how to move around, and the tour on offer.
// It is not modal: the view stays usable behind it. Any of its buttons dismisses it for good (prefs.welcomed).
export function Welcome({ onTour, onClose }: { onTour?: (() => void) | undefined; onClose: () => void }) {
  return (
    <Panel title="Welcome to Vastness" onClose={onClose} className={styles.card}>
      <p className={styles.lead}>
        The Sun, planets, moons and spacecraft where they really are, from NASA JPL Horizons, at true scale.
      </p>
      <p className={styles.hint}>
        Drag to turn the view and scroll to zoom. Search or pick an object to fly to it; the time bar moves the clock.
      </p>
      <div className={styles.actions}>
        {onTour && (
          <button type="button" className={styles.primary} onClick={onTour}>
            Take the tour
          </button>
        )}
        <button type="button" onClick={onClose}>
          Explore on my own
        </button>
      </div>
    </Panel>
  );
}
