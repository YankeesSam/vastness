// T-278 (VN-SCN-026): the orbit covariances of the catalog's comets, Apophis and the interstellar objects from the JPL
// Small-Body Database (sbdb.api, cov=mat), written to public/neo/uncertainty.json. The covariance also covers the
// non-gravitational parameters: A1 and A2 are kept where they are a plain inverse-square acceleration (Apophis), else
// only the six orbital elements' block. Pure: the fetching is tools/neo/build.ts.

import type { UncertaintyFile, UncertaintyOrbit } from "../../src/core/uncertainty.ts";
import { SBDB_API } from "./parse.ts";

export const UNCERTAINTY_CREDIT = "Orbit uncertainties: NASA/JPL Small-Body Database (orbit covariances)";

/** One object of data/neo.json's `uncertainty` list; from and until as in UncertaintyOrbit. */
export interface UncertaintyTarget {
  id: number;
  name: string;
  /** What SBDB is asked for. */
  sstr: string;
  from?: string;
  until?: string;
}

export const uncertaintyUrl = (sstr: string): string =>
  `${SBDB_API}?${new URLSearchParams({ sstr, cov: "mat", "full-prec": "true" }).toString()}`;

type Obj = Record<string, unknown>;
const LABELS = ["e", "q", "tp", "node", "peri", "i"];

const num = (v: unknown, what: string): number => {
  const x = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  if (v === "" || !Number.isFinite(x)) throw new RangeError(`${what}: "${String(v)}" is not a number`);
  return x;
};

export function parseUncertainty(json: unknown, target: UncertaintyTarget): UncertaintyOrbit {
  const j = json as Obj;
  const who = target.name;
  const obj = j.object as Obj | undefined;
  const orbit = j.orbit as Obj | undefined;
  if (!obj || !orbit) throw new RangeError(`SBDB ${who}: ${String(j.message ?? "no object or orbit")}`);
  if (Number(obj.spkid) !== target.id) throw new RangeError(`SBDB ${who}: SPK-ID ${String(obj.spkid)}`);
  if (orbit.equinox !== "J2000") throw new RangeError(`SBDB ${who}: equinox ${String(orbit.equinox)} is not J2000`);
  const cov = orbit.covariance as Obj | null | undefined;
  if (!cov) throw new RangeError(`SBDB ${who}: no covariance`);
  const labels = cov.labels as string[];
  if (LABELS.some((l, k) => labels[k] !== l)) throw new RangeError(`SBDB ${who}: covariance of ${labels.join(", ")}`);
  // The covariance has its own elements where its epoch is not the orbit's.
  const epoch = num(cov.epoch, `${who} covariance epoch`);
  if (!cov.elements && num(orbit.epoch, `${who} epoch`) !== epoch) {
    throw new RangeError(`SBDB ${who}: no elements at the covariance's epoch`);
  }
  const els = (cov.elements ?? orbit.elements) as { name: string; value: unknown }[];
  const el = (n: string): number => num(els.find((x) => x.name === n)?.value, `${who} ${n}`);
  const data = cov.data as unknown[][];
  // JPL's g(r) = ALN (r/R0)^-NM (1 + (r/R0)^NN)^-NK, given only where it is not the comets' standard water-ice law
  const pars = new Map(((orbit.model_pars ?? []) as Obj[]).map((p) => [String(p.name), p.value]));
  const plain =
    labels[6] === "A1" &&
    labels[7] === "A2" &&
    !pars.has("DT") &&
    Object.entries({ ALN: 1, NK: 0, NM: 2, R0: 1 }).every(([k, v]) => pars.has(k) && Number(pars.get(k)) === v);
  const dim = plain ? 8 : 6;
  const upper: number[] = [];
  for (let r = 0; r < dim; r++) for (let c = r; c < dim; c++) upper.push(num(data[r]?.[c], `${who} covariance`));
  return {
    id: target.id,
    name: who,
    orbit_id: String(orbit.orbit_id ?? ""),
    first_obs: String(orbit.first_obs ?? ""),
    last_obs: String(orbit.last_obs ?? ""),
    epoch_jd_tdb: epoch,
    e: el("e"),
    q_au: el("q"),
    tp_jd_tdb: el("tp"),
    node_deg: el("om"),
    peri_deg: el("w"),
    i_deg: el("i"),
    cov: upper,
    ...(plain ? { a1: num(pars.get("A1"), `${who} A1`) } : {}),
    ...(target.from ? { from: target.from } : {}),
    ...(target.until ? { until: target.until } : {}),
  };
}

export function buildUncertainty(objects: readonly UncertaintyOrbit[], retrieved: string): UncertaintyFile {
  return {
    source: `${SBDB_API} (cov=mat) per object`,
    credit: UNCERTAINTY_CREDIT,
    retrieved,
    objects: [...objects].sort((a, b) => a.id - b.id),
  };
}
