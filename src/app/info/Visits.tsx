import type { CatalogObject } from "../../core/catalog/schema";
import { visits, VISIT_TEXT, type Visit } from "../../core/catalog/visits";
import { LANDINGS } from "../../core/landings";
import { CATALOG } from "../catalog";
import { viewStore } from "../store/view";
import styles from "./InfoPanel.module.css";

// T-210 (VN-INF-008): the catalogue missions that orbited, flew by or landed on a natural body, oldest first; each
// name selects that mission and flies there, as choosing it anywhere does (VN-CAM-002).

function choose(id: number): void {
  viewStore.getState().select(id);
  viewStore.getState().setTarget(id);
}

function line(v: Visit): string {
  const first = v.events[0]!;
  const rest = v.events.length > 1 ? ` (and ${v.events.length - 1} more)` : "";
  return `${VISIT_TEXT[v.kind]}, ${first.date}${first.label === "Landed" ? "" : `: ${first.label}`}${rest}`;
}

export function Visits({ o }: { o: CatalogObject }) {
  const list = visits(o, CATALOG.objects, LANDINGS);
  if (list.length === 0) return null;
  return (
    <section className={styles.mission} aria-labelledby="visits-heading" data-visits={list.length}>
      <h4 id="visits-heading" className={styles.section}>
        Visited by
      </h4>
      <ul className={styles.list} aria-labelledby="visits-heading">
        {list.map((v) => (
          <li key={v.id} data-visit={v.kind}>
            <button type="button" onClick={() => choose(v.id)}>
              {v.name}
            </button>{" "}
            {line(v)}
          </li>
        ))}
      </ul>
    </section>
  );
}
