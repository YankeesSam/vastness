// T-122 (VN-EXT-020): the Gaia DR3 neighbourhood. One ADQL query on the ESA Gaia archive's TAP service keeps the
// stars with parallax over 20 mas (within 50 pc), parallax_over_error over 10 (distance to 10 % or better, so
// 1000/parallax needs no bias correction) and G under 15. Sizes were measured on the archive before choosing
// (session 38): 372,226 stars within 100 pc at parallax_over_error > 10; 48,809 within 50 pc; 28,957 within 50 pc and
// G < 15 (580 KB at 20 bytes a star), the cut kept.
// Positions are the Gaia epoch (J2016.0) ICRS directions turned to ecliptic J2000 (the obliquity Horizons uses,
// src/core/frames.ts), proper motion not applied: Barnard's Star, the fastest, moves 10.4"/yr, invisible at the
// scale the neighbourhood is shown. Temperatures are GSP-Phot's (teff_gspphot); where it is missing, the median
// GSP-Phot temperature of the set's stars of the same BP-RP (0.1 mag bins, linear between bins), so the colour
// comes from Gaia's own data; no BP-RP leaves the temperature unknown (drawn white).
// T-295 (VN-SCN-023): the query also takes pmra, pmdec and radial_velocity, and each star carries its space velocity
// (pc per Julian year, ecliptic J2000; spaceMotion in src/core/sky/propermotion.ts), so the scene can move the
// neighbourhood through deep time. Positions stay at the Gaia epoch, J2016.0. A star with no Gaia radial velocity
// (the faint end: DR3 measured them to about G 15 only for the cooler stars) moves across the sky only.

import { eclipticFromEquatorial } from "../../src/core/frames.ts";
import { encodeGaia, GAIA_STRIDE } from "../../src/core/sky/gaia.ts";
import { spaceMotion } from "../../src/core/sky/propermotion.ts";
import { unitFromRaDec } from "../../src/core/sky/stars.ts";

export const GAIA_TAP_SYNC = "https://gea.esac.esa.int/tap-server/tap/sync";

export const GAIA_LIMITS = { parallaxMinMas: 20, parallaxOverErrorMin: 10, gMax: 15 } as const;

export interface GaiaRow {
  /** Gaia DR3 source_id, kept as text (a 64-bit integer). */
  sourceId: string;
  raDeg: number;
  decDeg: number;
  parallaxMas: number;
  /** phot_g_mean_mag. */
  g: number;
  /** NaN when missing. */
  bpRp: number;
  /** teff_gspphot, K; NaN when missing. */
  teff: number;
  /** pmra (proper motion in RA times cos dec), mas/yr; NaN when missing. */
  pmRa: number;
  /** pmdec, mas/yr; NaN when missing. */
  pmDec: number;
  /** radial_velocity, km/s; NaN when missing. */
  rv: number;
}

export function gaiaQuery(): string {
  const l = GAIA_LIMITS;
  return (
    "SELECT source_id, ra, dec, parallax, phot_g_mean_mag, bp_rp, teff_gspphot, pmra, pmdec, radial_velocity " +
    "FROM gaiadr3.gaia_source " +
    `WHERE parallax > ${l.parallaxMinMas} AND parallax_over_error > ${l.parallaxOverErrorMin} ` +
    `AND phot_g_mean_mag < ${l.gMax} ORDER BY source_id`
  );
}

export function gaiaUrl(): string {
  const p = new URLSearchParams({ REQUEST: "doQuery", LANG: "ADQL", FORMAT: "csv", QUERY: gaiaQuery() });
  return `${GAIA_TAP_SYNC}?${p.toString()}`;
}

const COLUMNS = [
  "source_id",
  "ra",
  "dec",
  "parallax",
  "phot_g_mean_mag",
  "bp_rp",
  "teff_gspphot",
  "pmra",
  "pmdec",
  "radial_velocity",
] as const;

/** The archive's CSV: a header line, then one row per star; an empty field is a null. */
export function parseGaiaCsv(text: string): GaiaRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const head = (lines[0] ?? "").split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
  const idx = COLUMNS.map((c) => {
    const i = head.indexOf(c);
    if (i < 0) throw new Error(`gaia: no column ${c} in the CSV header`);
    return i;
  });
  const num = (s: string | undefined) => (s === undefined || s.trim() === "" ? NaN : Number(s));
  return lines.slice(1).map((line) => {
    const v = line.split(",");
    return {
      sourceId: (v[idx[0]!] ?? "").trim(),
      raDeg: num(v[idx[1]!]),
      decDeg: num(v[idx[2]!]),
      parallaxMas: num(v[idx[3]!]),
      g: num(v[idx[4]!]),
      bpRp: num(v[idx[5]!]),
      teff: num(v[idx[6]!]),
      pmRa: num(v[idx[7]!]),
      pmDec: num(v[idx[8]!]),
      rv: num(v[idx[9]!]),
    };
  });
}

const BIN = 0.1;
const binOf = (bpRp: number) => Math.round(bpRp / BIN);

/** A temperature for each row: its own GSP-Phot value, else the median of its BP-RP bin, else linear between bins. */
export function teffByColour(rows: readonly GaiaRow[]): (r: GaiaRow) => number {
  const bins = new Map<number, number[]>();
  for (const r of rows) {
    if (!Number.isFinite(r.bpRp) || !Number.isFinite(r.teff)) continue;
    const b = binOf(r.bpRp);
    (bins.get(b) ?? bins.set(b, []).get(b)!).push(r.teff);
  }
  const table = [...bins.entries()]
    .map(([b, ts]) => {
      const s = ts.sort((x, y) => x - y);
      const n = s.length;
      return [b * BIN, n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2] as const;
    })
    .sort((a, b) => a[0] - b[0]);
  return (r) => {
    if (Number.isFinite(r.teff)) return r.teff;
    if (!Number.isFinite(r.bpRp) || table.length === 0) return NaN;
    const own = bins.get(binOf(r.bpRp));
    if (own) return table.find(([c]) => binOf(c) === binOf(r.bpRp))![1];
    if (r.bpRp <= table[0]![0]) return table[0]![1];
    if (r.bpRp >= table.at(-1)![0]) return table.at(-1)![1];
    let i = 0;
    while (table[i + 1]![0] < r.bpRp) i++;
    const [c0, t0] = table[i]!;
    const [c1, t1] = table[i + 1]!;
    return t0 + ((r.bpRp - c0) / (c1 - c0)) * (t1 - t0);
  };
}

/** Numeric order of two source_id strings (64-bit, beyond float64's exact range). */
const bySourceId = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

/** The rows inside the limits with a position, brightest (G seen from the Sun) first, ties by source_id. */
export function selectGaia(rows: readonly GaiaRow[]): GaiaRow[] {
  const l = GAIA_LIMITS;
  return rows
    .filter(
      (r) => Number.isFinite(r.raDeg) && Number.isFinite(r.decDeg) && r.parallaxMas > l.parallaxMinMas && r.g < l.gMax,
    )
    .sort((a, b) => a.g - b.g || bySourceId(a.sourceId, b.sourceId));
}

/**
 * GAIA_STRIDE floats per star: ecliptic J2000 position in pc (J2016.0), absolute G, temperature, velocity in pc per
 * Julian year (missing proper motions or radial velocity count as zero).
 */
export function gaiaData(rows: readonly GaiaRow[], teff: (r: GaiaRow) => number): Float32Array {
  const out = new Float32Array(GAIA_STRIDE * rows.length);
  const eq = new Float64Array(3);
  const ecl = new Float64Array(3);
  const u = new Float64Array(3);
  const w = new Float64Array(3);
  rows.forEach((r, i) => {
    eclipticFromEquatorial(unitFromRaDec(r.raDeg, r.decDeg, eq), ecl);
    const pc = 1000 / r.parallaxMas;
    const abs = r.g + 5 * Math.log10(r.parallaxMas) - 10;
    spaceMotion(r.raDeg, r.decDeg, r.pmRa / 1000, r.pmDec / 1000, r.parallaxMas / 1000, r.rv, u, w);
    out.set(
      [ecl[0]! * pc, ecl[1]! * pc, ecl[2]! * pc, abs, teff(r), w[0]! * pc, w[1]! * pc, w[2]! * pc],
      GAIA_STRIDE * i,
    );
  });
  return out;
}

export function buildGaia(csv: string): { buffer: ArrayBuffer; count: number } {
  const rows = parseGaiaCsv(csv);
  const kept = selectGaia(rows);
  return { buffer: encodeGaia(gaiaData(kept, teffByColour(rows))), count: kept.length };
}
