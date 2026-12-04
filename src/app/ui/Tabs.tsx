import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-ACC-001): WAI-ARIA tabs with automatic activation: one tab stop, Arrow keys (wrapping), Home and End move
// and select. A selected tab that is no longer offered falls back to the first.

export interface Tab {
  id: string;
  label: string;
  panel: ReactNode;
}

export function Tabs({
  label,
  tabs,
  selected: selectedProp,
  onSelect,
  className,
}: {
  label: string;
  tabs: readonly Tab[];
  selected?: string | undefined;
  onSelect?: ((id: string) => void) | undefined;
  className?: string | undefined;
}) {
  const [own, setOwn] = useState<string | undefined>(undefined);
  const want = selectedProp ?? own;
  const current = tabs.find((t) => t.id === want) ?? tabs[0];
  const base = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const select = (id: string) => {
    setOwn(id);
    onSelect?.(id);
  };
  const onKey = (e: KeyboardEvent) => {
    const at = tabs.findIndex((t) => t.id === current?.id);
    const to =
      e.key === "ArrowRight"
        ? (at + 1) % tabs.length
        : e.key === "ArrowLeft"
          ? (at - 1 + tabs.length) % tabs.length
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? tabs.length - 1
              : -1;
    if (to < 0) return;
    e.preventDefault();
    e.stopPropagation(); // the arrows do not also orbit the camera
    select(tabs[to]!.id);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[to]?.focus();
  };
  if (!current) return null;
  return (
    <div className={className}>
      <div ref={listRef} role="tablist" aria-label={label} className={styles.tablist} onKeyDown={onKey}>
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={t.id === current.id}
            aria-controls={`${base}-panel`}
            tabIndex={t.id === current.id ? 0 : -1}
            className={styles.tab}
            onClick={() => select(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${base}-panel`}
        aria-labelledby={`${base}-tab-${current.id}`}
        className={styles.tabpanel}
        tabIndex={0}
      >
        {current.panel}
      </div>
    </div>
  );
}
