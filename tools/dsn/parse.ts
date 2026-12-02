// T-110 (VN-EXT-012): DSN Now (https://eyes.nasa.gov/dsn/) to public/dsn/dsn.json. dsn.xml lists, per complex, each
// dish with its pointing, activity, up and down signals and targets (id, range, round-trip light-time); config.xml
// gives the complexes' places, the dishes' names and sizes, and the spacecraft's friendly names.

import type { DsnComplex, DsnDish, DsnFile, DsnLink, DsnSignal } from "../../src/core/dsn/types.ts";

export interface XmlElement {
  name: string;
  /** 0 for the root. */
  depth: number;
  attrs: Record<string, string>;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) =>
    e[0] === "#"
      ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
      : ENTITIES[e.toLowerCase()]!,
  );
}

/** Elements in document order with their depth and attributes (text content is not needed and is skipped). */
export function parseXml(xml: string): XmlElement[] {
  const out: XmlElement[] = [];
  let depth = 0;
  const tag = /<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+\s*=\s*"[^"]*")*)\s*(\/?)>|<\?[^>]*\?>|<!--[\s\S]*?-->/g;
  for (const m of xml.matchAll(tag)) {
    if (m[2] === undefined) continue; // declaration or comment
    if (m[1] === "/") {
      depth--;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of m[3]!.matchAll(/([\w:.-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]!] = decode(a[2]!);
    out.push({ name: m[2], depth, attrs });
    if (m[4] !== "/") depth++;
  }
  return out;
}

const num = (s: string | undefined): number => (s === undefined || s === "" ? NaN : Number(s));
const positive = (s: string | undefined): number | undefined => {
  const v = num(s);
  return Number.isFinite(v) && v > 0 ? v : undefined;
};

/** The network itself (maintenance, upgrades), not a spacecraft. */
const DSN_TARGET = "99";

export function buildDsn(
  dsnXml: string,
  configXml: string,
  meta: Omit<DsnFile, "time" | "complexes" | "dishes">,
): DsnFile {
  const dsn = parseXml(dsnXml);
  const config = parseXml(configXml);
  if (dsn[0]?.name !== "dsn" || config[0]?.name !== "config") throw new Error("not a DSN Now dsn.xml and config.xml");
  // <timestamp> holds the instant as text; every <station> carries the same value as an attribute
  const ms = num(dsn.find((e) => e.name === "station")?.attrs.timeUTC);
  if (!Number.isFinite(ms)) throw new Error("DSN Now dsn.xml has no time");

  const complexes: DsnComplex[] = [];
  const dishInfo = new Map<string, { name: string; type: string }>();
  const craftNames = new Map<string, string>();
  let site: string | null = null;
  for (const e of config) {
    if (e.name === "site") {
      site = e.attrs.name!;
      complexes.push({
        id: site,
        name: e.attrs.friendlyName!,
        lat: num(e.attrs.latitude),
        lon: num(e.attrs.longitude),
      });
    } else if (e.name === "dish" && site)
      dishInfo.set(e.attrs.name!, { name: e.attrs.friendlyName!, type: e.attrs.type! });
    else if (e.name === "spacecraft") craftNames.set(e.attrs.name!.toLowerCase(), e.attrs.friendlyName!);
  }

  const dishes: DsnDish[] = [];
  let complex = "";
  let dish: DsnDish | null = null;
  let ups: Array<Record<string, string>> = [];
  let downs: Array<Record<string, string>> = [];
  const signal = (list: Array<Record<string, string>>, craft: number): DsnSignal | undefined => {
    const s = list.find((a) => a.active === "true" && num(a.spacecraftID) === craft);
    return s ? { bps: num(s.dataRate) || 0, band: s.band ?? "" } : undefined;
  };
  for (const e of dsn) {
    if (e.name === "station") complex = e.attrs.name!;
    else if (e.name === "dish") {
      const info = dishInfo.get(e.attrs.name!);
      dish = {
        id: e.attrs.name!,
        name: info?.name ?? e.attrs.name!,
        complex,
        type: info?.type ?? "",
        azimuth: num(e.attrs.azimuthAngle),
        elevation: num(e.attrs.elevationAngle),
        activity: e.attrs.activity ?? "",
        links: [],
      };
      dishes.push(dish);
      ups = [];
      downs = [];
    } else if (dish && e.name === "upSignal") ups.push(e.attrs);
    else if (dish && e.name === "downSignal") downs.push(e.attrs);
    else if (dish && e.name === "target" && e.attrs.id !== DSN_TARGET) {
      const craft = -num(e.attrs.id);
      const code = e.attrs.name!;
      const link: DsnLink = { craft, code, name: craftNames.get(code.toLowerCase()) ?? code };
      const rangeKm = positive(e.attrs.downlegRange);
      const rtltS = positive(e.attrs.rtlt);
      const up = signal(ups, craft);
      const down = signal(downs, craft);
      if (rangeKm !== undefined) link.rangeKm = rangeKm;
      if (rtltS !== undefined) link.rtltS = rtltS;
      if (up) link.up = up;
      if (down) link.down = down;
      dish.links.push(link);
    }
  }
  if (dishes.length === 0) throw new Error("DSN Now dsn.xml lists no dishes");
  complexes.sort((a, b) => a.name.localeCompare(b.name));
  dishes.sort((a, b) => a.complex.localeCompare(b.complex) || dishNumber(a.id) - dishNumber(b.id));
  return { ...meta, time: new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z"), complexes, dishes };
}

const dishNumber = (id: string): number => num(id.replace(/\D/g, ""));
