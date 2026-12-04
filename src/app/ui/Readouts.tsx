import type { ReactNode } from "react";
import styles from "./ui.module.css";

// T-159 (VN-ACC-002): read-out rows, label and value, as a description list.
export function Readouts({
  rows,
  className,
}: {
  rows: readonly (readonly [ReactNode, ReactNode])[];
  className?: string | undefined;
}) {
  return (
    <dl className={[styles.readouts, className].filter(Boolean).join(" ")}>
      {rows.map(([label, value], i) => (
        <div key={i} className={styles.readoutRow}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
