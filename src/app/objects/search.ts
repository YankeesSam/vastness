import type { CatalogObject } from "../../core/catalog/schema";
import { fold } from "../../core/fold";
import { EXO_HOSTS, isExoHostId } from "../../core/exoplanets";

// VN-CAT-003: the object list's groups and its type-ahead. Pure.

export type Group =
  | "Sun and planets"
  | "Dwarf planets"
  | "Asteroids"
  | "Moons"
  | "Comets"
  | "Spacecraft"
  | "Spent hardware"
  | "Earth satellites"
  | "Neighbour stars"
  | "Exoplanet hosts"
  | "Landing sites";
export const GROUPS: readonly Group[] = [
  "Sun and planets",
  "Dwarf planets",
  "Asteroids",
  "Moons",
  "Comets",
  "Spacecraft",
  "Spent hardware",
  "Earth satellites",
  "Neighbour stars",
  "Exoplanet hosts",
  "Landing sites",
];

export function groupOf(o: Pick<CatalogObject, "type" | "id">): Group {
  if (o.type === "satellite") return "Earth satellites";
  if (o.type === "hardware") return "Spent hardware"; // VN-CAT-014
  if (o.type === "landing") return "Landing sites"; // VN-EXT-029
  if (o.type === "neighbour" && isExoHostId(o.id)) return "Exoplanet hosts"; // VN-EXT-014
  if (o.type === "neighbour") return "Neighbour stars"; // VN-EXT-032
  if (o.type === "comet") return "Comets"; // VN-EXT-015
  if (o.type === "dwarf") return "Dwarf planets"; // VN-SCN-008
  if (o.type === "asteroid") return "Asteroids"; // T-185
  return o.type === "spacecraft" ? "Spacecraft" : o.type === "moon" ? "Moons" : "Sun and planets";
}

export { fold };

/**
 * How well `query` matches any of the object's names: 0 a name starts with it, 1 a word in a name starts with it,
 * 2 a name contains it; -1 no match. An empty query matches everything at 0.
 */
export function matchRank(o: Pick<CatalogObject, "name" | "aliases">, query: string): number {
  const q = fold(query);
  if (q === "") return 0;
  let best = -1;
  for (const n of [o.name, ...o.aliases]) {
    const f = fold(n);
    const r = f.startsWith(q) ? 0 : ` ${f}`.includes(` ${q}`) ? 1 : f.includes(q) ? 2 : -1;
    if (r >= 0 && (best < 0 || r < best)) best = r;
  }
  return best;
}

export interface GroupedResult {
  group: Group;
  objects: CatalogObject[];
}

/**
 * The objects that match, grouped in GROUPS order. Within a group: by match rank, then the given order for the Sun,
 * planets and moons (from the Sun outwards), by name for spacecraft and nearest first for exoplanet hosts. Empty
 * groups are left out.
 */
/** T-153: exoplanet hosts nearest first (their parallax, largest first). */
const HOST_RANK = new Map([...EXO_HOSTS].sort((a, b) => b.plxMas - a.plxMas).map((h, i) => [h.id, i]));

export function searchObjects(
  objects: readonly CatalogObject[],
  query: string,
  order: readonly number[],
): GroupedResult[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  const out: GroupedResult[] = [];
  for (const group of GROUPS) {
    const hits = objects
      .filter((o) => groupOf(o) === group)
      .map((o) => ({ o, r: matchRank(o, query) }))
      .filter((x) => x.r >= 0)
      .sort(
        (a, b) =>
          a.r - b.r ||
          (group === "Spacecraft"
            ? a.o.name.localeCompare(b.o.name)
            : group === "Exoplanet hosts"
              ? (HOST_RANK.get(a.o.id) ?? 1e9) - (HOST_RANK.get(b.o.id) ?? 1e9)
              : (pos.get(a.o.id) ?? 1e9) - (pos.get(b.o.id) ?? 1e9)),
      )
      .map((x) => x.o);
    if (hits.length > 0) out.push({ group, objects: hits });
  }
  return out;
}

/**
 * The object Enter picks: one whose name is the query (T-244: "apollo 11" is the landing site, not the Apollo 11
 * S-IVB in the earlier group), else the best match across groups (lowest rank; ties to the earlier group).
 */
export function firstMatch(
  objects: readonly CatalogObject[],
  query: string,
  order: readonly number[],
): CatalogObject | null {
  let best: CatalogObject | null = null;
  let bestR = Infinity;
  const groups = searchObjects(objects, query, order);
  const q = fold(query);
  for (const g of groups) {
    const exact = q === "" ? undefined : g.objects.find((o) => fold(o.name) === q);
    if (exact) return exact;
  }
  for (const g of groups) {
    const o = g.objects[0]!;
    const r = matchRank(o, query);
    if (r < bestR) {
      best = o;
      bestR = r;
    }
  }
  return best;
}

/**
 * T-153 (VN-CAT-003): the combobox's options: every match, best rank first, then in group order; a name that is the
 * query comes before every other (T-244: "apollo 11" lists the landing site before the Apollo 11 S-IVB).
 */
export function searchResults(
  objects: readonly CatalogObject[],
  query: string,
  order: readonly number[],
): { object: CatalogObject; group: Group }[] {
  const q = fold(query);
  const rank = (o: CatalogObject): number => (q !== "" && fold(o.name) === q ? -1 : matchRank(o, query));
  return searchObjects(objects, query, order)
    .flatMap((g) => g.objects.map((o) => ({ object: o, group: g.group, r: rank(o) })))
    .sort((a, b) => a.r - b.r)
    .map(({ object, group }) => ({ object, group }));
}

/** The groups whose entries are listed under the body they belong to (T-153). */
export const BY_PARENT: ReadonlySet<Group> = new Set<Group>(["Moons", "Landing sites"]);

export interface Subgroup {
  /** Horizons ID of the body. */
  parent: number;
  /** Its name, or "Other" when the catalog does not have it. */
  name: string;
  objects: CatalogObject[];
}

/**
 * T-153: moons under their planet, landing sites under their body. Bodies in the given order (from the Sun outwards),
 * then by name; entries keep their order.
 */
export function byParent(
  objects: readonly CatalogObject[],
  all: ReadonlyMap<number, CatalogObject>,
  order: readonly number[],
): Subgroup[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  const subs = new Map<number, Subgroup>();
  for (const o of objects) {
    const parent = o.parent ?? 0;
    let s = subs.get(parent);
    if (!s) subs.set(parent, (s = { parent, name: all.get(parent)?.name ?? "Other", objects: [] }));
    s.objects.push(o);
  }
  return [...subs.values()].sort(
    (a, b) => (pos.get(a.parent) ?? 1e9) - (pos.get(b.parent) ?? 1e9) || a.name.localeCompare(b.name),
  );
}

const STATE_HEADINGS = { operating: "Operating", ended: "Ended", unclear: "Unclear" } as const;

/**
 * T-239 (VN-CAT-009): spacecraft under their mission state, operating, ended, then unclear; entries keep their order.
 * A craft without a status is listed as unclear.
 */
export function byState(objects: readonly CatalogObject[]): { name: string; objects: CatalogObject[] }[] {
  return (Object.keys(STATE_HEADINGS) as (keyof typeof STATE_HEADINGS)[])
    .map((k) => ({ name: STATE_HEADINGS[k], objects: objects.filter((o) => (o.status?.state ?? "unclear") === k) }))
    .filter((s) => s.objects.length > 0);
}
