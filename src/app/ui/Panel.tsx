import { useId, type ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-UI-001): a panel surface with a title and, when it can be closed, a ✕ button named after it.
export function Panel({
  title,
  onClose,
  className,
  id,
  children,
}: {
  title: string;
  onClose?: (() => void) | undefined;
  className?: string | undefined;
  id?: string | undefined;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section id={id} className={[styles.panel, className].filter(Boolean).join(" ")} aria-labelledby={headingId}>
      <div className={styles.panelHead}>
        <h2 id={headingId} className={styles.panelTitle}>
          {title}
        </h2>
        {onClose && (
          <button type="button" className={styles.iconButton} aria-label={`Close ${title}`} onClick={onClose}>
            <span aria-hidden="true">✕</span>
          </button>
        )}
      </div>
      <div className={styles.panelBody}>{children}</div>
    </section>
  );
}
