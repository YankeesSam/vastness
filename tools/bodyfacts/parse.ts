// T-209 (VN-INF-007): parsers for the physical facts of natural bodies. Public-domain sources, all US government:
// NASA NSSDCA's Planetary and Sun fact sheets (HTML tables), JPL SSD's planetary satellite physical parameters and
// mean elements (HTML tables), and the JPL Small-Body Database API (JSON). Each value keeps the key of its source;
// values computed here (mass from GM, gravity and escape speed from GM and radius) are marked derived.

import { G_KM3, type Fact, type FactKey } from "../../src/core/bodyfacts.ts";

export const SOURCES = {
  nssdca: { title: "NASA NSSDCA Planetary Fact Sheet", url: "https://nssdc.gsfc.nasa.gov/planetary/factsheet/" },
  "nssdca-sun": {
    title: "NASA NSSDCA Sun Fact Sheet",
    url: "https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html",
  },
  "jpl-sats": {
    title: "JPL SSD Planetary Satellite Physical Parameters",
    url: "https://ssd.jpl.nasa.gov/sats/phys_par/",
  },
  "jpl-elem": { title: "JPL SSD Planetary Satellite Mean Elements", url: "https://ssd.jpl.nasa.gov/sats/elem/" },
  sbdb: { title: "JPL Small-Body Database", url: "https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html" },
} as const;

export const SBDB_API = "https://ssd-api.jpl.nasa.gov/sbdb.api";

export function sbdbUrl(designation: string): string {
  return `${SBDB_API}?sstr=${encodeURIComponent(designation)}&phys-par=1`;
}

/** NSSDCA's column names to Horizons IDs. */
export const NSSDCA_COLUMNS: Record<string, number> = {
  MERCURY: 199,
  VENUS: 299,
  EARTH: 399,
  MOON: 301,
  MARS: 499,
  JUPITER: 599,
  SATURN: 699,
  URANUS: 799,
  NEPTUNE: 899,
  PLUTO: 999,
};

function cellText(html: string): string {
  return html
    .replace(/<sup>\s*([^<]*)<\/sup>/g, "^$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The rows of every table in the page, each a list of cell texts. */
export function tableRows(html: string): string[][] {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) =>
    [...m[1]!.matchAll(/<t[dh][^>]*>([\s\S]*?)(?=<t[dh][\s>]|$)/gi)].map((c) => cellText(c[1]!)),
  );
}

/** "12,104" or "27.3*" or "-5832.5" as a number; "Unknown*", "n/a" and "<0.0002" as null. */
export function num(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.replace(/,/g, "").replace(/\*$/, "").replace(/\.$/, "").trim();
  if (!/^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(t)) return null;
  return Number(t);
}

function push(out: Fact[], k: FactKey, v: number | null, src: string, derived = false): void {
  if (v === null || !Number.isFinite(v)) return;
  // derived values keep 6 significant digits: more than any source gives
  out.push(derived ? { k, v: Number(v.toPrecision(6)), src, derived: true } : { k, v, src });
}

/** Gravity (m/s²) and escape speed (km/s) from GM (km³/s²) and radius (km). */
function fromGm(out: Fact[], gm: number | null, radius: number | null, src: string): void {
  if (gm === null || radius === null || gm <= 0 || radius <= 0) return;
  push(out, "gravity", (gm / radius ** 2) * 1000, src, true);
  push(out, "escape", Math.sqrt((2 * gm) / radius), src, true);
}

/** The Planetary Fact Sheet (metric): one column per planet, the Moon and Pluto. */
export function parsePlanetSheet(html: string): Map<number, Fact[]> {
  const rows = tableRows(html);
  const header = rows.find((r) => r.includes("MERCURY"));
  if (!header) throw new Error("NSSDCA planetary fact sheet: no header row");
  const cols = header.map((h) => NSSDCA_COLUMNS[h.trim()] ?? null);
  const byLabel = new Map<string, string[]>();
  for (const r of rows) if (r.length === header.length && r[0]) byLabel.set(r[0], r);
  const row = (label: string): string[] => {
    for (const [k, v] of byLabel) if (k.startsWith(label)) return v;
    throw new Error(`NSSDCA planetary fact sheet: no row "${label}"`);
  };
  const out = new Map<number, Fact[]>();
  const src = "nssdca";
  cols.forEach((id, c) => {
    if (id === null) return;
    const f: Fact[] = [];
    const v = (label: string) => num(row(label)[c]);
    const d = v("Diameter");
    push(f, "radius", d === null ? null : d / 2, src);
    const m = v("Mass");
    push(f, "mass", m === null ? null : m * 1e24, src);
    push(f, "density", v("Density"), src);
    push(f, "gravity", v("Gravity"), src);
    push(f, "escape", v("Escape Velocity"), src);
    push(f, "rotation", v("Rotation Period"), src);
    push(f, "day", v("Length of Day"), src);
    // the Moon's period is around Earth (marked * on the sheet)
    push(f, "period", v("Orbital Period"), src);
    push(f, "tilt", v("Obliquity to Orbit"), src);
    push(f, "temperature", v("Mean Temperature"), src);
    push(f, "pressure", v("Surface Pressure"), src);
    push(f, "moons", v("Number of Moons"), src);
    out.set(id, f);
  });
  return out;
}

/** The Sun Fact Sheet's bulk and rotational parameters (the Sun column). */
export function parseSunSheet(html: string): Fact[] {
  const rows = tableRows(html);
  const sun = (label: string): number | null => num(rows.find((r) => r[0]?.startsWith(label))?.[1]);
  const f: Fact[] = [];
  const src = "nssdca-sun";
  push(f, "radius", sun("Volumetric mean radius"), src);
  const m = sun("Mass");
  push(f, "mass", m === null ? null : m * 1e24, src);
  push(f, "density", sun("Mean density"), src);
  push(f, "gravity", sun("Surface gravity"), src);
  push(f, "escape", sun("Escape velocity"), src);
  push(f, "rotation", sun("Sidereal rotation period"), src);
  push(f, "tilt", sun("Obliquity to ecliptic"), src);
  if (f.length < 7) throw new Error(`NSSDCA Sun fact sheet: ${f.length} of 7 values found`);
  return f;
}

/** JPL's satellite physical parameters: GM, mean radius and density by NAIF code. */
export function parseSatPhys(html: string): Map<number, Fact[]> {
  const start = html.indexOf('id="sat_phys_par"');
  if (start < 0) throw new Error("JPL satellite physical parameters: no table");
  const table = html.slice(start, html.indexOf("</table>", start));
  const out = new Map<number, Fact[]>();
  const src = "jpl-sats";
  for (const r of tableRows(table)) {
    const code = num(r[2]);
    if (code === null || r.length < 12) continue;
    const gm = num(r[3]);
    const radius = num(r[6]);
    const density = num(r[9]);
    const f: Fact[] = [];
    push(f, "radius", radius, src);
    push(f, "mass", gm === null ? null : gm / G_KM3, src, true);
    push(f, "density", density === null ? null : density * 1000, src);
    fromGm(f, gm, radius, src);
    out.set(code, f);
  }
  return out;
}

/** JPL's satellite mean elements: the orbital period P (days) by NAIF code, first row of each. */
export function parseSatPeriods(html: string): Map<number, number> {
  const start = html.indexOf('id="sat_elem"');
  if (start < 0) throw new Error("JPL satellite mean elements: no table");
  const table = html.slice(start, html.indexOf("</table>", start));
  const rows = tableRows(table);
  const head = rows.find((r) => r.includes("Code"));
  if (!head) throw new Error("JPL satellite mean elements: no header");
  const ci = head.indexOf("Code");
  const pi = head.findIndex((h) => /^P \(days\)$/.test(h));
  if (pi < 0) throw new Error("JPL satellite mean elements: no P (days) column");
  const out = new Map<number, number>();
  for (const r of rows) {
    const code = num(r[ci]);
    const p = num(r[pi]);
    if (code !== null && p !== null && !out.has(code)) out.set(code, p);
  }
  return out;
}

interface SbdbAnswer {
  object?: { fullname?: string };
  phys_par?: { name: string; value: string | null; units?: string | null }[];
  orbit?: { elements?: { name: string; value: string | null }[] };
}

/** A Small-Body Database answer: diameter, GM, density, rotation, albedo and the orbital period. */
export function parseSbdb(json: string): Fact[] {
  const a = JSON.parse(json) as SbdbAnswer;
  if (!a.object) throw new Error("SBDB: no object in the answer");
  const p = (name: string) => num(a.phys_par?.find((x) => x.name === name)?.value ?? undefined);
  const f: Fact[] = [];
  const src = "sbdb";
  const d = p("diameter");
  const radius = d === null ? null : d / 2;
  const gm = p("GM");
  push(f, "radius", radius, src);
  push(f, "mass", gm === null ? null : gm / G_KM3, src, true);
  const rho = p("density");
  push(f, "density", rho === null ? null : rho * 1000, src);
  fromGm(f, gm, radius, src);
  push(f, "rotation", p("rot_per"), src);
  const per = num(a.orbit?.elements?.find((e) => e.name === "per")?.value ?? undefined);
  push(f, "period", per, src);
  push(f, "albedo", p("albedo"), src);
  return f;
}

/** The order FACT_KEYS gives. */
export function ordered(f: Fact[], keys: readonly FactKey[]): Fact[] {
  return [...f].sort((a, b) => keys.indexOf(a.k) - keys.indexOf(b.k));
}
