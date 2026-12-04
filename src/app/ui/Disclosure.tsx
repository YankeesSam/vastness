import { useId, useState, type ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-ACC-001): a disclosure: a button with aria-expanded, a chevron and an optional count, and the content it
// shows. Controlled with open/onToggle, or uncontrolled from defaultOpen.
export function Disclosure({
  title,
  count,
  open: openProp,
  defaultOpen = false,
  onToggle,
  children,
}: {
  title: string;
  count?: number | undefined;
  open?: boolean | undefined;
  defaultOpen?: boolean | undefined;
  onToggle?: ((open: boolean) => void) | undefined;
  children: ReactNode;
}) {
  const [own, setOwn] = useState(defaultOpen);
  const open = openProp ?? own;
  const contentId = useId();
  return (
    <div className={styles.disclosure}>
      <button
        type="button"
        className={styles.disclosureButton}
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => {
          setOwn(!open);
          onToggle?.(!open);
        }}
      >
        <span aria-hidden="true" className={styles.chevron} data-open={open}>
          ▸
        </span>
        <span>{title}</span>
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </button>
      <div id={contentId} hidden={!open}>
        {open && children}
      </div>
    </div>
  );
}
