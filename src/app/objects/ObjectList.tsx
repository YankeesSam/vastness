import { useMemo, useState } from "react";
import type { CatalogObject } from "../../core/catalog/schema";
import { Disclosure } from "../ui/Disclosure";
import { BY_PARENT, byParent, byState, searchObjects, searchResults, type Group } from "./search";
import styles from "./ObjectList.module.css";

// VN-CAT-003: the searchable object list, grouped by type (Sun and planets, moons, spacecraft). T-153: each group is a
// disclosure with its count (Sun and planets open, the rest closed, remembered in prefs); moons are listed under
// their planet and landing sites under their body. The search box (in the top bar) is a combobox (VN-ACC-001,
// VN-ACC-002): its listbox under the box takes Arrow keys, Enter and Escape, and a polite status says how many match;
// Enter picks the highlighted option or the best match. While a query is typed every matching group shows open.

/** The objects shown, the display order of the Sun, planets and moons (Horizons IDs), and what choosing does. */
interface Common {
  objects: readonly CatalogObject[];
  order: readonly number[];
  /** Select and fly to. */
  onChoose(id: number): void;
}

export const OBJECT_LIST_ID = "object-list";
/** VN-ACC-001: the `/` shortcut focuses this. */
export const OBJECT_SEARCH_ID = "object-search";
export const OBJECT_RESULTS_ID = "object-results";
/** How many options the listbox shows; the count says how many match in all. */
export const MAX_OPTIONS = 10;

const optionId = (i: number): string => `${OBJECT_RESULTS_ID}-${i}`;
const matches = (n: number): string => (n === 1 ? "1 match" : `${n} matches`);

export function ObjectSearch({
  objects,
  order,
  query,
  onQuery,
  onChoose,
  className,
}: Common & { query: string; onQuery(q: string): void; className?: string | undefined }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const results = useMemo(
    () => (query.trim() === "" ? [] : searchResults(objects, query, order)),
    [objects, query, order],
  );
  const shown = results.slice(0, MAX_OPTIONS);
  const expanded = open && query.trim() !== "";
  const choose = (o: CatalogObject) => {
    setOpen(false);
    setActive(-1);
    onChoose(o.id);
  };
  return (
    <div className={`${styles.combo} ${className ?? ""}`}>
      <input
        id={OBJECT_SEARCH_ID}
        className={styles.box}
        type="text"
        role="combobox"
        autoComplete="off"
        placeholder="Search objects"
        aria-label="Search objects"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={OBJECT_RESULTS_ID}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            if (shown.length === 0) return;
            e.preventDefault();
            setOpen(true);
            const n = shown.length;
            const step = e.key === "ArrowDown" ? 1 : -1;
            setActive(!expanded || active < 0 ? (step > 0 ? 0 : n - 1) : (active + step + n) % n);
          } else if (e.key === "Enter") {
            e.preventDefault();
            const r = (expanded && active >= 0 ? shown[active] : undefined) ?? results[0];
            if (r) choose(r.object);
          } else if (e.key === "Escape") {
            if (expanded) {
              e.stopPropagation();
              setOpen(false);
              setActive(-1);
            } else if (query !== "") {
              e.stopPropagation();
              onQuery("");
            }
          }
        }}
      />
      <span role="status" className="visually-hidden">
        {query.trim() === "" ? "" : matches(results.length)}
      </span>
      {expanded && (
        <div className={styles.popup}>
          <ul id={OBJECT_RESULTS_ID} role="listbox" aria-label="Search results" className={styles.options}>
            {shown.map((r, i) => (
              <li
                key={r.object.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                className={styles.option}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(r.object)}
              >
                <span>{r.object.name}</span>
                <span className={styles.kind}>{r.group}</span>
              </li>
            ))}
          </ul>
          <p className={styles.matches} aria-hidden="true">
            {results.length === 0
              ? `No object matches “${query}”.`
              : results.length > shown.length
                ? `${shown.length} of ${matches(results.length)}`
                : matches(results.length)}
          </p>
        </div>
      )}
    </div>
  );
}

function Entries({
  objects,
  selection,
  onChoose,
}: {
  objects: readonly CatalogObject[];
  selection: number | null;
  onChoose(id: number): void;
}) {
  return (
    <ul className={styles.list}>
      {objects.map((o) => (
        <li key={o.id}>
          <button type="button" aria-current={selection === o.id} onClick={() => onChoose(o.id)}>
            {o.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ObjectList({
  objects,
  order,
  query,
  selection,
  onChoose,
  all,
  openGroups,
  onOpenGroups,
}: Common & {
  query: string;
  selection: number | null;
  /** Every object by ID, to name the parent bodies. */
  all: ReadonlyMap<number, CatalogObject>;
  openGroups: readonly Group[];
  onOpenGroups(groups: Group[]): void;
}) {
  const groups = useMemo(() => searchObjects(objects, query, order), [objects, query, order]);
  const searching = query.trim() !== "";
  return (
    <div id={OBJECT_LIST_ID}>
      {groups.length === 0 && <p className={styles.none}>No object matches “{query}”.</p>}
      {groups.map((g) => (
        <Disclosure
          key={g.group}
          title={g.group}
          count={g.objects.length}
          open={searching || openGroups.includes(g.group)}
          onToggle={(open) => onOpenGroups(open ? [...openGroups, g.group] : openGroups.filter((x) => x !== g.group))}
        >
          <section aria-label={g.group}>
            {BY_PARENT.has(g.group) ? (
              byParent(g.objects, all, order).map((s) => (
                <div key={s.parent}>
                  <h4 className={styles.parent}>{s.name}</h4>
                  <Entries objects={s.objects} selection={selection} onChoose={onChoose} />
                </div>
              ))
            ) : g.group === "Spacecraft" ? (
              byState(g.objects).map((s) => (
                <div key={s.name}>
                  <h4 className={styles.parent}>{s.name}</h4>
                  <Entries objects={s.objects} selection={selection} onChoose={onChoose} />
                </div>
              ))
            ) : (
              <Entries objects={g.objects} selection={selection} onChoose={onChoose} />
            )}
          </section>
        </Disclosure>
      ))}
    </div>
  );
}
