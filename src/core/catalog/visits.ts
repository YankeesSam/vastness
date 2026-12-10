import type { CatalogObject } from "./schema";

// T-210 (VN-INF-008): which catalogue missions visited a natural body, from the catalogue alone: events whose label
// names the body (flybys, arrivals, landings and milestones), spacecraft whose parent is the body (orbiters), and
// landing sites on it. Pure.

export type VisitKind = "orbit" | "flyby" | "landing" | "visit";

export interface VisitEvent {
  date: string;
  label: string;
}

export interface Visit {
  /** The object to select: the spacecraft or the landing site. */
  id: number;
  name: string;
  kind: VisitKind;
  /** The earliest date among its events. */
  date: string;
  events: VisitEvent[];
}

export interface VisitSite {
  id: number;
  name: string;
  body: number;
  date: string;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A word-bounded match of any of the body's names; not inside a compound ("Sun-Earth L2" visits neither). */
function namePattern(body: CatalogObject): RegExp {
  const names = [body.name, ...body.aliases].filter((n) => n.length > 1).map(escape);
  return new RegExp(`(^|[^\\p{L}\\d-])(${names.join("|")})($|[^\\p{L}\\d-])`, "u");
}

/** The missions and landings that visited the body, oldest first. */
export function visits(body: CatalogObject, objects: readonly CatalogObject[], sites: readonly VisitSite[]): Visit[] {
  const re = namePattern(body);
  const out: Visit[] = [];
  for (const o of objects) {
    if (o.type !== "spacecraft") continue;
    const events: { date: string; kind: string; label: string }[] = (o.events ?? []).filter((e) => re.test(e.label));
    const orbiter = body.id !== 10 && o.parent === body.id;
    if (orbiter && events.length === 0) {
      const arrival = (o.events ?? []).filter((e) => e.kind === "arrival");
      events.push(
        ...(arrival.length ? arrival : o.launch ? [{ date: o.launch, kind: "launch", label: "Launch" }] : []),
      );
    }
    if (events.length === 0) continue;
    events.sort((a, b) => a.date.localeCompare(b.date));
    const kinds = new Set(events.map((e) => e.kind));
    const kind: VisitKind =
      orbiter || kinds.has("arrival")
        ? "orbit"
        : kinds.has("flyby")
          ? "flyby"
          : events.some((e) => /\bland/i.test(e.label))
            ? "landing"
            : "visit";
    out.push({
      id: o.id,
      name: o.name,
      kind,
      date: events[0]!.date,
      events: events.map((e) => ({ date: e.date, label: e.label })),
    });
  }
  for (const s of sites) {
    if (s.body !== body.id) continue;
    out.push({ id: s.id, name: s.name, kind: "landing", date: s.date, events: [{ date: s.date, label: "Landed" }] });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

export const VISIT_TEXT: Record<VisitKind, string> = {
  orbit: "orbited",
  flyby: "flew by",
  landing: "landed",
  visit: "visited",
};
