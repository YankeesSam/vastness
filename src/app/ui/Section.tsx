import type { ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-ACC-002): a section named by its heading (the small upper-case title the panels use).
export function Section({
  title,
  className,
  children,
}: {
  title: string;
  className?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={[styles.section, className].filter(Boolean).join(" ")}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {children}
    </section>
  );
}
