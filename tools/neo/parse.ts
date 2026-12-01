// T-087 (VN-EXT-002): near-Earth objects passing Earth within dist_max_au over the `days` after the build date, from
// the CNEOS close-approach API (cad.api), each with its orbit from the SBDB API (sbdb.api) for drawing. Pure: the
// fetching is tools/neo/build.ts. The build date is fixed in data/neo.json so a rebuild on the same cache is
// byte-identical (VN-GEN-010).

export const CAD_API = "https://ssd-api.jpl.nasa.gov/cad.api";
export const SBDB_API = "https://ssd-api.jpl.nasa.gov/sbdb.api";
export const NEO_CREDIT =
  "Close approaches: NASA/JPL Center for Near Earth Object Studies (CNEOS) close-approach data API; orbits: JPL Small-Body Database API";

export interface NeoConfig {
  /** UTC calendar date the window starts on. */
  build_date: string;
  days: number;
  dist_max_au: number;
}

export interface Approach {
  des: string;
  orbit_id: string;
  /** Time of the close approach, JD TDB, and as CAD formats it (TDB, to the minute). */
  jd_tdb: number;
  time_tdb: string;
  /** Nominal, minimum and maximum (3-sigma) approach distance, au. */
  dist_au: number;
  dist_min_au: number;
  dist_max_au: number;
  /** Speed relative to Earth at the approach, and without Earth's gravity, km/s. */
  v_rel_km_s: number;
  v_inf_km_s: number | null;
  /** 3-sigma uncertainty of the time, as CAD gives it ("< 00:01", "00:02", "1_02:03"). */
  t_sigma: string;
  /** Absolute magnitude. */
  h: number | null;
}

export interface SbdbOrbit {
  fullname: string;
  neo: boolean;
  pha: boolean;
  orbit_class: string;
  /** Heliocentric osculating elements, ecliptic and equinox J2000, at the epoch. */
  orbit: {
    epoch_jd_tdb: number;
    orbit_id: string;
    e: number;
    a_au: number;
    q_au: number;
    i_deg: number;
    node_deg: number;
    peri_deg: number;
    ma_deg: number;
    n_deg_d: number;
  };
}

const DAY_MS = 86_400_000;
const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const windowEnd = (c: NeoConfig): string => isoDay(Date.parse(`${c.build_date}T00:00:00Z`) + c.days * DAY_MS);

export function cadUrl(c: NeoConfig): string {
  const q = new URLSearchParams({
    "date-min": c.build_date,
    "date-max": windowEnd(c),
    "dist-max": String(c.dist_max_au),
    body: "Earth",
    sort: "date",
    fullname: "true",
  });
  return `${CAD_API}?${q.toString()}`;
}

export function sbdbUrl(des: string): string {
  // full-prec: without it SBDB rounds every element to three significant figures (a = "2.01" au).
  return `${SBDB_API}?${new URLSearchParams({ sstr: des, "full-prec": "true" }).toString()}`;
}

type Obj = Record<string, unknown>;
const num = (v: unknown, what: string): number => {
  const x = Number(v);
  if (typeof v !== "string" && typeof v !== "number") throw new RangeError(`${what}: no value`);
  if (!Number.isFinite(x)) throw new RangeError(`${what}: "${String(v)}" is not a number`);
  return x;
};
const numOrNull = (v: unknown, what: string): number | null =>
  v === null || v === undefined || v === "" ? null : num(v, what);

const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
}; // prettier-ignore

/** "2026-Dec-03 14:57" to "2026-12-03 14:57". */
function cdText(cd: string): string {
  const m = /^(\d{4})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2})$/.exec(cd);
  if (!m || !MONTHS[m[2]!]) throw new RangeError(`CAD date "${cd}" is not YYYY-Mon-DD hh:mm`);
  return `${m[1]}-${MONTHS[m[2]!]}-${m[3]} ${m[4]}`;
}

/** The CAD rows by field name, in time order (then designation), each approach once. */
export function parseCad(json: unknown): Approach[] {
  const j = json as Obj;
  if (j.code !== undefined || j.error !== undefined) {
    throw new RangeError(`CAD: ${String(j.message ?? j.error ?? j.code)}`);
  }
  if (Number(j.count) === 0) return [];
  const fields = j.fields as string[] | undefined;
  const data = j.data as unknown[][] | undefined;
  if (!Array.isArray(fields) || !Array.isArray(data)) throw new RangeError("CAD: no fields or data");
  const need = ["des", "orbit_id", "jd", "cd", "dist", "dist_min", "dist_max", "v_rel", "v_inf", "t_sigma_f", "h"];
  const col: Record<string, number> = {};
  for (const f of need) {
    const k = fields.indexOf(f);
    if (k < 0) throw new RangeError(`CAD: no "${f}" field`);
    col[f] = k;
  }
  const seen = new Set<string>();
  const out: Approach[] = [];
  for (const r of data) {
    const get = (f: string): unknown => r[col[f]!];
    const des = String(get("des")).trim();
    const a: Approach = {
      des,
      orbit_id: String(get("orbit_id")),
      jd_tdb: num(get("jd"), `${des} jd`),
      time_tdb: cdText(String(get("cd"))),
      dist_au: num(get("dist"), `${des} dist`),
      dist_min_au: num(get("dist_min"), `${des} dist_min`),
      dist_max_au: num(get("dist_max"), `${des} dist_max`),
      v_rel_km_s: num(get("v_rel"), `${des} v_rel`),
      v_inf_km_s: numOrNull(get("v_inf"), `${des} v_inf`),
      t_sigma: String(get("t_sigma_f")),
      h: numOrNull(get("h"), `${des} h`),
    };
    const key = `${a.des} ${a.jd_tdb}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out.sort((x, y) => x.jd_tdb - y.jd_tdb || (x.des < y.des ? -1 : x.des > y.des ? 1 : 0));
}

/** The SBDB object's identity and heliocentric ecliptic J2000 elements. */
export function parseSbdb(json: unknown): SbdbOrbit {
  const j = json as Obj;
  if (j.code !== undefined || j.list !== undefined) {
    throw new RangeError(`SBDB: ${String(j.message ?? "more than one object matches")}`);
  }
  const obj = j.object as Obj | undefined;
  const orbit = j.orbit as Obj | undefined;
  if (!obj || !orbit) throw new RangeError("SBDB: no object or orbit");
  if (orbit.equinox !== "J2000") throw new RangeError(`SBDB: equinox ${String(orbit.equinox)} is not J2000`);
  const els = new Map((orbit.elements as { name: string; value: unknown }[]).map((e) => [e.name, e.value]));
  const el = (n: string): number => num(els.get(n), `${String(obj.des)} ${n}`);
  const cls = obj.orbit_class as Obj | undefined;
  return {
    fullname: String(obj.fullname ?? obj.des).trim(),
    neo: obj.neo === true,
    pha: obj.pha === true,
    orbit_class: String(cls?.name ?? ""),
    orbit: {
      epoch_jd_tdb: num(orbit.epoch, "epoch"),
      orbit_id: String(orbit.orbit_id ?? ""),
      e: el("e"),
      a_au: el("a"),
      q_au: el("q"),
      i_deg: el("i"),
      node_deg: el("om"),
      peri_deg: el("w"),
      ma_deg: el("ma"),
      n_deg_d: el("n"),
    },
  };
}

export interface NeoFile {
  source: string;
  credit: string;
  retrieved: string;
  window: { start: string; end: string; days: number; dist_max_au: number; body: "Earth" };
  approaches: (Approach & SbdbOrbit)[];
}

export function buildNeo(
  rows: readonly Approach[],
  orbits: ReadonlyMap<string, SbdbOrbit>,
  c: NeoConfig,
  retrieved: string,
): NeoFile {
  return {
    source: `${CAD_API} (dist-max ${c.dist_max_au} au, body Earth); ${SBDB_API} per object`,
    credit: NEO_CREDIT,
    retrieved,
    window: { start: c.build_date, end: windowEnd(c), days: c.days, dist_max_au: c.dist_max_au, body: "Earth" },
    approaches: rows.map((r) => {
      const o = orbits.get(r.des);
      if (!o) throw new RangeError(`no SBDB orbit for ${r.des}`);
      return { ...r, ...o };
    }),
  };
}
