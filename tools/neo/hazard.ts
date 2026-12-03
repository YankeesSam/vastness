// T-121 (VN-EXT-019): impact hazard and impacts from JPL SSD/CNEOS at build time: Sentry's impact-risk list (kept to
// the highest cumulative Palermo scale, count in data/neo.json), Scout's unconfirmed new near-Earth objects with one
// of Scout's sampled orbits each where Scout gives one, and the CNEOS fireball reports with a location. Pure: the
// fetching is tools/neo/build.ts.

import type { Fireball, HazardFile, ScoutObject, ScoutOrbit, SentryObject } from "../../src/core/neo/types.ts";

const SSD = "https://ssd-api.jpl.nasa.gov";
export const SENTRY_API = `${SSD}/sentry.api`;
export const SCOUT_API = `${SSD}/scout.api`;
export const FIREBALL_API = `${SSD}/fireball.api`;
export const HAZARD_CREDIT =
  "Impact risk: NASA/JPL Center for Near Earth Object Studies (CNEOS) Sentry; new objects: NASA/JPL CNEOS Scout; fireballs: NASA/JPL CNEOS Fireball and Bolide reports (US Government sensors)";

export const sentryUrl = (): string => SENTRY_API;
export const scoutUrl = (): string => SCOUT_API;
export const fireballUrl = (): string => FIREBALL_API;
export const scoutOrbitUrl = (name: string): string =>
  `${SCOUT_API}?${new URLSearchParams({ tdes: name, orbits: "1", "n-orbits": "1" }).toString()}`;

type Obj = Record<string, unknown>;
const num = (v: unknown, what: string): number => {
  if (typeof v !== "string" && typeof v !== "number") throw new RangeError(`${what}: no value`);
  const x = Number(v);
  if (!Number.isFinite(x)) throw new RangeError(`${what}: "${String(v)}" is not a number`);
  return x;
};
// "NaN" is how Sentry says a value was not computed (v_inf of the temporarily captured 2006 RH120).
const numOrNull = (v: unknown, what: string): number | null =>
  v === null || v === undefined || v === "" || v === "NaN" ? null : num(v, what);

function checkError(api: string, j: Obj): void {
  if (j.error !== undefined || j.code !== undefined || j.message !== undefined) {
    throw new RangeError(`${api}: ${String(j.error ?? j.message ?? j.code)}`);
  }
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Sentry's summary list, highest cumulative Palermo scale first (then designation). */
export function parseSentry(json: unknown): SentryObject[] {
  const j = json as Obj;
  checkError("Sentry", j);
  const rows = j.data as Obj[] | undefined;
  if (!Array.isArray(rows)) throw new RangeError("Sentry: no data");
  const out = rows.map((r): SentryObject => {
    const des = String(r.des).trim();
    return {
      des,
      fullname: String(r.fullname ?? des).trim(),
      h: numOrNull(r.h, `${des} h`),
      diameter_km: numOrNull(r.diameter, `${des} diameter`),
      ip: num(r.ip, `${des} ip`),
      ps_cum: numOrNull(r.ps_cum, `${des} ps_cum`),
      ps_max: numOrNull(r.ps_max, `${des} ps_max`),
      ts_max: numOrNull(r.ts_max, `${des} ts_max`),
      n_imp: num(r.n_imp, `${des} n_imp`),
      range: String(r.range ?? ""),
      last_obs: String(r.last_obs ?? ""),
      v_inf_km_s: numOrNull(r.v_inf, `${des} v_inf`),
    };
  });
  const ps = (o: SentryObject): number => o.ps_cum ?? -Infinity;
  return out.sort((a, b) => ps(b) - ps(a) || byText(a.des, b.des));
}

/** Scout's summary list in name order, without orbits (parseScoutOrbit adds them). */
export function parseScout(json: unknown): ScoutObject[] {
  const j = json as Obj;
  checkError("Scout", j);
  if (Number(j.count) === 0) return [];
  const rows = j.data as Obj[] | undefined;
  if (!Array.isArray(rows)) throw new RangeError("Scout: no data");
  return rows
    .map((r): ScoutObject => {
      const name = String(r.objectName).trim();
      const n = (k: string) => numOrNull(r[k], `${name} ${k}`);
      return {
        name,
        neo_score: num(r.neoScore, `${name} neoScore`),
        pha_score: num(r.phaScore, `${name} phaScore`),
        geocentric_score: num(r.geocentricScore, `${name} geocentricScore`),
        ieo_score: num(r.ieoScore, `${name} ieoScore`),
        rating: n("rating"),
        ca_dist_ld: n("caDist"),
        v_inf_km_s: n("vInf"),
        moid_au: n("moid"),
        h: n("H"),
        vmag: n("Vmag"),
        n_obs: num(r.nObs, `${name} nObs`),
        arc_h: n("arc"),
        unc_arcmin: n("unc"),
        unc_p1_arcmin: n("uncP1"),
        last_run: String(r.lastRun ?? ""),
        orbit: null,
      };
    })
    .sort((a, b) => byText(a.name, b.name));
}

/** The first sampled orbit of a Scout orbits=1 reply, or null where Scout gives none. */
export function parseScoutOrbit(json: unknown): ScoutOrbit | null {
  const j = json as Obj;
  checkError("Scout", j);
  const o = j.orbits as { fields?: string[]; data?: unknown[][] } | null | undefined;
  if (!o || !Array.isArray(o.fields) || !Array.isArray(o.data) || o.data.length === 0) return null;
  const row = o.data[0]!;
  const name = String(j.objectName ?? "");
  const get = (f: string): number => {
    const k = o.fields!.indexOf(f);
    if (k < 0) throw new RangeError(`Scout orbits: no "${f}" field`);
    return num(row[k], `${name} ${f}`);
  };
  return {
    epoch_jd_tdb: get("epoch"),
    e: get("ec"),
    q_au: get("qr"),
    tp_jd_tdb: get("tp"),
    i_deg: get("inc"),
    node_deg: get("om"),
    peri_deg: get("w"),
  };
}

/** Fireballs with a location, newest first; the totals count the ones without. */
export function parseFireballs(json: unknown): { total: number; unlocated: number; events: Fireball[] } {
  const j = json as Obj;
  checkError("Fireball", j);
  if (Number(j.count) === 0) return { total: 0, unlocated: 0, events: [] };
  const fields = j.fields as string[] | undefined;
  const data = j.data as unknown[][] | undefined;
  if (!Array.isArray(fields) || !Array.isArray(data)) throw new RangeError("Fireball: no fields or data");
  const col: Record<string, number> = {};
  for (const f of ["date", "energy", "impact-e", "lat", "lat-dir", "lon", "lon-dir", "alt", "vel"]) {
    const k = fields.indexOf(f);
    if (k < 0) throw new RangeError(`Fireball: no "${f}" field`);
    col[f] = k;
  }
  const events: Fireball[] = [];
  let unlocated = 0;
  for (const r of data) {
    const get = (f: string): unknown => r[col[f]!];
    const d = String(get("date"));
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/.exec(d);
    if (!m) throw new RangeError(`Fireball date "${d}" is not YYYY-MM-DD hh:mm:ss`);
    if (get("lat") === null || get("lon") === null) {
      unlocated++;
      continue;
    }
    const latDir = get("lat-dir");
    const lonDir = get("lon-dir");
    if ((latDir !== "N" && latDir !== "S") || (lonDir !== "E" && lonDir !== "W")) {
      throw new RangeError(`Fireball ${d}: direction ${String(latDir)} ${String(lonDir)}`);
    }
    events.push({
      date: `${m[1]}T${m[2]}Z`,
      // the API gives the radiated energy in units of 10^10 J
      energy_j: Number((num(get("energy"), `${d} energy`) * 1e10).toPrecision(12)),
      impact_kt: num(get("impact-e"), `${d} impact-e`),
      lat: (latDir === "S" ? -1 : 1) * num(get("lat"), `${d} lat`),
      lon: (lonDir === "W" ? -1 : 1) * num(get("lon"), `${d} lon`),
      alt_km: numOrNull(get("alt"), `${d} alt`),
      vel_km_s: numOrNull(get("vel"), `${d} vel`),
    });
  }
  events.sort((a, b) => byText(b.date, a.date));
  return { total: data.length, unlocated, events };
}

export function buildHazard(
  sentry: readonly SentryObject[],
  scout: readonly ScoutObject[],
  fireballs: { total: number; unlocated: number; events: Fireball[] },
  sentryMax: number,
  retrieved: string,
): HazardFile {
  const kept = sentry.slice(0, sentryMax);
  return {
    source: `${SENTRY_API} (top ${sentryMax} by cumulative Palermo scale); ${SCOUT_API} (one sampled orbit per object, orbits=1); ${FIREBALL_API} (located events)`,
    credit: HAZARD_CREDIT,
    retrieved,
    sentry: { total: sentry.length, kept: kept.length, objects: kept },
    scout: { objects: [...scout] },
    fireballs,
  };
}
