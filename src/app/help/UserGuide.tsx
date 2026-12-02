import { useEffect, useRef } from "react";
import source from "../../../docs/USER_GUIDE.md?raw";
import about from "../about/About.module.css";
import { parseGuide, type Inline } from "./guide";
import styles from "./UserGuide.module.css";

// VN-DOC-004: the short user guide, opened from the Help menu. Escape is caught in the capture phase so it closes
// the guide without also releasing the camera's follow; focus returns where it was.
const GUIDE = parseGuide(source);

function Text({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.kind === "bold" ? (
          <strong key={i}>{p.text}</strong>
        ) : p.kind === "key" ? (
          <kbd key={i}>{p.text}</kbd>
        ) : p.kind === "link" ? (
          <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">
            {p.text}
          </a>
        ) : (
          p.text
        ),
      )}
    </>
  );
}

export default function UserGuide({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    closeRef.current?.focus();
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
    <div className={about.backdrop} onClick={onClose}>
      <div
        className={`${about.dialog} ${styles.guide}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="guide-title">{GUIDE.title}</h2>
        {GUIDE.blocks.map((b, i) =>
          b.kind === "h" ? (
            <h3 key={i}>{b.text}</h3>
          ) : b.kind === "p" ? (
            <p key={i}>
              <Text parts={b.text} />
            </p>
          ) : (
            <ul key={i}>
              {b.items.map((item, j) => (
                <li key={j}>
                  <Text parts={item} />
                </li>
              ))}
            </ul>
          ),
        )}
        <button ref={closeRef} type="button" className={about.close} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
