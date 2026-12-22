// T-108 (VN-EXT-014): known exoplanets and their host stars from the NASA Exoplanet Archive (TAP, table pscomppars:
// one row per planet, the archive's composite of the best-determined values), cross-matched to the stars the app
// draws: the named neighbour stars (data/neighbours.json, VN-EXT-026) first, then the Yale Bright Star Catalogue
// (the star field, V 6.5 and brighter, tools/stars). A host matches a star within MATCH_ARCMIN (the archive's
// positions are at the Gaia epoch 2016.0 or so, the catalogues' at J2000: up to an arcminute apart for the fastest
// nearby stars) and within MATCH_MAG in V; hosts that match nothing, and star-field hosts without a distance, are left out (the app does not draw them). Pure:
// no network or files (tools/exoplanets/build.ts does those).

export const TAP_URL = "https://exoplanetarchive.ipac.caltech.edu/TAP/sync";
export const COLUMNS = [
  "pl_name",
  "hostname",
  "hd_name",
  "hip_name",
  "ra",
  "dec",
  "sy_dist",
  "sy_vmag",
  "st_spectype",
  "st_teff",
  "pl_orbper",
  "pl_orbsmax",
  "pl_orbeccen",
  "pl_rade",
  "pl_bmasse",
  "pl_bmassprov",
  "disc_year",
  "discoverymethod",
] as const;
/** Bright enough for the star field, or near enough to be a named neighbour. */
export const QUERY = `select ${COLUMNS.join(",")} from pscomppars where sy_vmag <= 7 or sy_dist <= 15`;

export function tapUrl(query = QUERY): string {
  return `${TAP_URL}?query=${encodeURIComponent(query)}&format=json`;
}

/** Arcminutes and V magnitudes a host and a catalogue star may differ by. */
export const MATCH_ARCMIN = 2;
/**
 * The named neighbours are few and far apart on the sky, and the nearest move fastest (Barnard's Star 10.4"/yr: 2.8'
 * between J2000 and the Gaia epoch), so a wider radius for them.
 */
export const NEIGHBOUR_MATCH_ARCMIN = 5;
/** V of the faintest, reddest neighbours differs between sources by more (TRAPPIST-1: 18.80 SIMBAD, 17.02 archive). */
export const NEIGHBOUR_MATCH_MAG = 2;
export const MATCH_MAG = 1;

export interface Planet {
  name: string;
  /** Orbital period, days. */
  periodDays: number | null;
  /** Semi-major axis, AU (T-271). */
  aAu: number | null;
  /** Orbital eccentricity (T-271). */
  ecc: number | null;
  /** Radius, Earth radii (measured by transit, or the archive's estimate from the mass when flagged so). */
  radiusEarth: number | null;
  /** Mass or minimum mass (M sin i), Earth masses. */
  massEarth: number | null;
  /** What massEarth is (pl_bmassprov): a mass, a minimum mass (M sin i), or estimated from the radius. */
  massKind: "mass" | "msini" | "estimate" | null;
  year: number;
  method: string;
}

export interface Host {
  name: string;
  hd: string | null;
  hip: string | null;
  raDeg: number;
  decDeg: number;
  distPc: number | null;
  vmag: number | null;
  spType: string | null;
  teffK: number | null;
  planets: Planet[];
}

type Row = Record<(typeof COLUMNS)[number], unknown>;

/** Code-point order: the same on every machine (localeCompare follows the locale). */
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** Rounds to `d` significant digits (deterministic output, no false precision). */
export const sig = (v: number | null, d = 4): number | null => (v === null ? null : Number(v.toPrecision(d)));

function massKind(prov: string | null): Planet["massKind"] {
  if (prov === null) return null;
  if (prov === "Mass" || prov === "Msin(i)/sin(i)") return "mass"; // the latter: M sin i with the inclination known
  if (prov === "Msini") return "msini";
  if (prov === "M-R relationship") return "estimate";
  throw new Error(`exoplanets: unknown pl_bmassprov ${prov}`);
}

/** The TAP JSON answer (an array of rows) grouped into hosts, each with its planets by period; hosts by name. */
export function parseHosts(json: string): Host[] {
  const rows = JSON.parse(json) as unknown;
  if (!Array.isArray(rows)) throw new Error(`exoplanets: expected an array of rows, got ${String(json).slice(0, 200)}`);
  const hosts = new Map<string, Host>();
  for (const r of rows as Row[]) {
    const host = str(r.hostname);
    const name = str(r.pl_name);
    const ra = num(r.ra);
    const dec = num(r.dec);
    const year = num(r.disc_year);
    const method = str(r.discoverymethod);
    if (!host || !name || ra === null || dec === null || year === null || !method)
      throw new Error(`exoplanets: incomplete row ${JSON.stringify(r)}`);
    let h = hosts.get(host);
    if (!h) {
      h = {
        name: host,
        hd: str(r.hd_name),
        hip: str(r.hip_name),
        raDeg: ra,
        decDeg: dec,
        distPc: sig(num(r.sy_dist)),
        vmag: sig(num(r.sy_vmag), 3),
        spType: str(r.st_spectype),
        teffK: num(r.st_teff) === null ? null : Math.round(num(r.st_teff)!),
        planets: [],
      };
      hosts.set(host, h);
    }
    h.planets.push({
      name,
      periodDays: sig(num(r.pl_orbper)),
      aAu: sig(num(r.pl_orbsmax)),
      ecc: sig(num(r.pl_orbeccen), 3),
      radiusEarth: sig(num(r.pl_rade), 3),
      massEarth: sig(num(r.pl_bmasse), 3),
      massKind: massKind(str(r.pl_bmassprov)),
      year,
      method,
    });
  }
  const byPeriod = (a: Planet, b: Planet) =>
    (a.periodDays ?? Infinity) - (b.periodDays ?? Infinity) || byText(a.name, b.name);
  for (const h of hosts.values()) h.planets.sort(byPeriod);
  return [...hosts.values()].sort((a, b) => byText(a.name, b.name));
}

const DEG = Math.PI / 180;

/** Angular separation, arcminutes. */
export function separationArcmin(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const s =
    Math.sin(dec1 * DEG) * Math.sin(dec2 * DEG) +
    Math.cos(dec1 * DEG) * Math.cos(dec2 * DEG) * Math.cos((ra1 - ra2) * DEG);
  return (Math.acos(Math.min(1, Math.max(-1, s))) / DEG) * 60;
}

export interface CatalogueStar {
  /** HR number (Bright Star Catalogue) or a neighbour id. */
  key: number;
  raDeg: number;
  decDeg: number;
  vmag: number | null;
}

/** The nearest star within `arcmin` whose V agrees within `mag` (where both have one); or null. */
export function matchStar(
  h: Host,
  stars: readonly CatalogueStar[],
  arcmin = MATCH_ARCMIN,
  mag = MATCH_MAG,
): CatalogueStar | null {
  let best: CatalogueStar | null = null;
  let bestSep = arcmin;
  for (const s of stars) {
    if (Math.abs(s.decDeg - h.decDeg) > arcmin / 60) continue;
    const sep = separationArcmin(h.raDeg, h.decDeg, s.raDeg, s.decDeg);
    if (sep > bestSep) continue;
    if (h.vmag !== null && s.vmag !== null && Math.abs(h.vmag - s.vmag) > mag) continue;
    best = s;
    bestSep = sep;
  }
  return best;
}

/** Ids of the star-field hosts: EXOHOST_ID_BASE + HR number, stable across rebuilds. */
export const EXOHOST_ID_BASE = 9_100_000;

export interface ExoplanetsFile {
  source: string;
  query: string;
  retrieved: string;
  /** Planets of the named neighbour stars, by the neighbour's id. */
  neighbours: Record<string, { host: string; planets: Planet[] }>;
  /** Star-field hosts (Bright Star Catalogue), by HR number. */
  hosts: (Host & { id: number; hr: number })[];
}

/** Cross-matches hosts: a named neighbour first, else a Bright Star Catalogue star; unmatched hosts are dropped. */
export function crossMatch(
  hosts: readonly Host[],
  neighbours: readonly CatalogueStar[],
  bsc: readonly CatalogueStar[],
  retrieved: string,
): ExoplanetsFile {
  const out: ExoplanetsFile = { source: TAP_URL + " (pscomppars)", query: QUERY, retrieved, neighbours: {}, hosts: [] };
  for (const h of hosts) {
    const n = matchStar(h, neighbours, NEIGHBOUR_MATCH_ARCMIN, NEIGHBOUR_MATCH_MAG);
    if (n) {
      const k = String(n.key);
      if (out.neighbours[k]) throw new Error(`exoplanets: ${h.name} and ${out.neighbours[k].host} both match ${k}`);
      out.neighbours[k] = { host: h.name, planets: h.planets };
      continue;
    }
    const b = matchStar(h, bsc);
    // a star-field host is placed at its distance; without one (mu2 Sco in 2026-12) it cannot be
    if (!b || h.distPc === null) continue;
    if (out.hosts.some((x) => x.hr === b.key)) throw new Error(`exoplanets: two hosts match HR ${b.key}`);
    out.hosts.push({ ...h, id: EXOHOST_ID_BASE + b.key, hr: b.key });
  }
  out.hosts.sort((a, b) => a.hr - b.hr);
  return out;
}
