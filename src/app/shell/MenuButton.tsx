import { useEffect, useRef, useState, type ReactNode } from "react";

// VN-ACC-001 (T-156, D-027): the WAI-ARIA menu button pattern. Opening the menu (click, Enter, Space, ArrowDown or
// ArrowUp on the button) focuses its first item (ArrowUp: the last); ArrowDown/ArrowUp move with wrap-around, Home and
// End jump; Escape, Tab, a choice or a pointer press outside closes it. Keys are caught in the capture phase and marked
// handled while it is open, so Escape does not also release the camera's follow and the arrows do not orbit it.

const ITEMS = '[role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"]';

export interface MenuApi {
  /** Close the menu, put focus back on its button, then run the action (a dialog it opens returns focus there). */
  choose(action: () => void): () => void;
}

export function MenuButton({
  label,
  icon,
  className,
  menuClassName,
  children,
}: {
  label: string;
  icon: ReactNode;
  className?: string | undefined;
  menuClassName?: string | undefined;
  children: (api: MenuApi) => ReactNode;
}) {
  const [open, setOpen] = useState<false | "first" | "last">(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const first = items();
    (open === "last" ? first[first.length - 1] : first[0])?.focus();

    const onKey = (e: KeyboardEvent) => {
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const move = (i: number) => {
        e.preventDefault();
        e.stopPropagation();
        all[(i + all.length) % all.length]?.focus();
      };
      switch (e.key) {
        case "ArrowDown":
          return move(at + 1);
        case "ArrowUp":
          return move(at < 0 ? -1 : at - 1);
        case "Home":
          return move(0);
        case "End":
          return move(-1);
        case "Escape":
          e.preventDefault();
          e.stopPropagation();
          return close(true);
        case "Tab":
          return close(false); // focus moves on as Tab would; the menu goes away
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) close(false);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onPointer, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onPointer, true);
    };
  }, [open]);

  const api: MenuApi = {
    choose: (action) => () => {
      close(true);
      action();
    },
  };

  return (
    <div ref={wrapRef} className={className}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open !== false}
        onClick={() => setOpen((o) => (o ? false : "first"))}
        onKeyDown={(e) => {
          if (open || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
          e.preventDefault();
          e.stopPropagation();
          setOpen(e.key === "ArrowUp" ? "last" : "first");
        }}
      >
        {icon}
      </button>
      {open && (
        <ul ref={menuRef} className={menuClassName} role="menu" aria-label={label}>
          {children(api)}
        </ul>
      )}
    </div>
  );
}
