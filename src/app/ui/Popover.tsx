import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-ACC-001): a button that opens a non-modal dialog under it (a bottom sheet on a narrow screen, by CSS).
// Opening focuses the first control inside; Escape closes it and returns focus to the button, and is marked handled
// in the capture phase so the camera keeps its follow; a pointer press outside closes it.

const FOCUSABLE = "button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])";

export function Popover({
  label,
  button,
  buttonLabel,
  className,
  buttonClassName,
  children,
}: {
  /** The dialog's accessible name. */
  label: string;
  /** What the button shows (its name too, unless buttonLabel is given). */
  button: ReactNode;
  buttonLabel?: string | undefined;
  className?: string | undefined;
  buttonClassName?: string | undefined;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    (dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE) ?? dialogRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={[styles.popoverWrap, className].filter(Boolean).join(" ")}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClassName}
        aria-label={buttonLabel}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-haspopup="dialog"
        onClick={() => setOpen((o) => !o)}
      >
        {button}
      </button>
      {open && (
        <div ref={dialogRef} id={id} className={styles.popover} role="dialog" aria-label={label} tabIndex={-1}>
          {children}
        </div>
      )}
    </div>
  );
}
