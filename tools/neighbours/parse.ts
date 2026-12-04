// T-144 (VN-EXT-032): physical data for the named neighbour stars (data/neighbours.json), from two catalogues:
// - angular diameters measured by interferometry, from the JMMC Measured Stellar Diameters Catalogue (JMDC, Duvert
//   2016, VizieR II/345), one cone search per star at its SIMBAD position;
// - effective temperatures from SIMBAD's measurement table mesFe_h (CDS), every value under the star's identifier.
// The choice is mechanical so a rebuild gives the same file: the diameter is the limb-darkened one with the smallest
// relative error among the direct interferometric measurements (method 1) of the source nearest the position, within
// MATCH_ARCSEC; the temperature is the median of the values published since 2000. A star with neither keeps none
// (the brown dwarfs and the faintest, which these catalogues do not hold). Pure: no I/O.

/** VizieR's ASU service (the Harvard mirror; the CDS host is reached the same way). */
export const VIZIER = "https://vizier.cfa.harvard.edu/viz-bin/asu-tsv";
/** SIMBAD TAP (the Harvard mirror, as for the positions, docs/DATA_SOURCES.md). */
export const SIMBAD_TAP = "https://simbad.harvard.edu/simbad/sim-tap/sync";

/** A JMDC row is the star's only when it lies this close to the SIMBAD position (J2000 both). */
export const MATCH_ARCSEC = 3;
/** Temperatures published before this year are left out (photographic-era values scatter widely). */
export const TEFF_SINCE = 2000;

export function jmdcUrl(raDeg: number, decDeg: number): string {
  const q = new URLSearchParams({
    "-source": "II/345/jmdc",
    "-c": `${raDeg.toFixed(6)} ${decDeg >= 0 ? "+" : ""}${decDeg.toFixed(6)}`,
    "-c.rs": "20",
    "-out.add": "_r",
    "-sort": "_r",
    "-out": "ID1,LDdiam,e_LDdiam,Band,Method,BibCode",
    "-out.max": "500",
  });
  return `${VIZIER}?${q.toString()}`;
}

export function teffUrl(simbadIds: readonly string[]): string {
  const list = simbadIds.map((s) => `'${s.replace(/'/g, "''")}'`).join(", ");
  const query =
    "SELECT i.id AS sid, f.teff AS teff, f.bibcode AS bib FROM mesFe_h AS f JOIN ident AS i ON i.oidref = f.oidref " +
    `WHERE i.id IN (${list}) AND f.teff IS NOT NULL ORDER BY sid, bib, teff`;
  const q = new URLSearchParams({ REQUEST: "doQuery", LANG: "ADQL", FORMAT: "csv", QUERY: query });
  return `${SIMBAD_TAP}?${q.toString()}`;
}

export interface JmdcRow {
  /** Distance from the search position, arcsec. */
  r: number;
  id: string;
  /** Limb-darkened diameter and its error, mas (NaN where blank). */
  ld: number;
  eld: number;
  band: string;
  method: number;
  bibcode: string;
}

/** The data rows of a VizieR ASU TSV answer (comments, the header, units and dashes skipped). */
export function parseJmdc(tsv: string): JmdcRow[] {
  const lines = tsv.split("\n").filter((l) => l.trim() !== "" && !l.startsWith("#"));
  if (lines.length < 3) return [];
  const head = lines[0]!.split("\t").map((s) => s.trim());
  const col = (name: string): number => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`JMDC answer has no ${name} column`);
    return i;
  };
  const [r, id, ld, eld, band, method, bib] = ["_r", "ID1", "LDdiam", "e_LDdiam", "Band", "Method", "BibCode"].map(
    col,
  ) as [number, number, number, number, number, number, number];
  const num = (s: string | undefined): number => (s === undefined || s.trim() === "" ? NaN : Number(s));
  return lines.slice(2).flatMap((l) => {
    if (/^-+(\t-+)*\s*$/.test(l)) return [];
    const c = l.split("\t");
    return [
      {
        r: num(c[r]),
        id: (c[id] ?? "").trim(),
        ld: num(c[ld]),
        eld: num(c[eld]),
        band: (c[band] ?? "").trim(),
        method: num(c[method]),
        bibcode: (c[bib] ?? "").trim(),
      },
    ];
  });
}

export interface Diameter {
  /** Limb-darkened angular diameter and its error, mas. */
  ldMas: number;
  errMas: number;
  band: string;
  bibcode: string;
}

/** The star's diameter from its JMDC rows (see the header), or null. */
export function chooseDiameter(rows: readonly JmdcRow[]): Diameter | null {
  const near = rows.filter((x) => x.r <= MATCH_ARCSEC).sort((a, b) => a.r - b.r);
  if (near.length === 0) return null;
  const id = near[0]!.id;
  const ok = near.filter((x) => x.id === id && x.method === 1 && x.ld > 0 && x.eld > 0 && x.bibcode !== "");
  ok.sort((a, b) => a.eld / a.ld - b.eld / b.ld || a.bibcode.localeCompare(b.bibcode));
  const best = ok[0];
  return best ? { ldMas: best.ld, errMas: best.eld, band: best.band, bibcode: best.bibcode } : null;
}

export interface TeffRow {
  id: string;
  teff: number;
  bibcode: string;
}

/** SIMBAD's CSV answer (first line the header: id, teff, bibcode). */
export function parseTeff(csv: string): TeffRow[] {
  const lines = csv.split("\n").filter((l) => l.trim() !== "");
  return lines.slice(1).map((l) => {
    const cells = [...l.matchAll(/"([^"]*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((m) => m[1] ?? m[2] ?? "");
    return { id: cells[0]!, teff: Number(cells[1]), bibcode: cells[2]! };
  });
}

export interface Teff {
  /** Median, K (whole kelvin). */
  k: number;
  /** How many values it is the median of. */
  n: number;
}

/** Median of the star's temperatures published since TEFF_SINCE, or null. */
export function chooseTeff(rows: readonly TeffRow[], simbad: string): Teff | null {
  const v = rows
    .filter((x) => x.id === simbad && Number(x.bibcode.slice(0, 4)) >= TEFF_SINCE && x.teff > 0)
    .map((x) => x.teff)
    .sort((a, b) => a - b);
  if (v.length === 0) return null;
  const m = v.length >> 1;
  const k = v.length % 2 === 1 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
  return { k: Math.round(k), n: v.length };
}
