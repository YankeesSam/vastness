// T-162 (VN-EXT-033): NOAA SWPC's Solar Region Summaries (SRS) and Daily Solar Data (DSD), parsed into one file a
// year (public/spaceweather/srs/YYYY.json): the sunspot regions of each day (position, area, longitudinal extent,
// spot count) and the SESC daily sunspot number. Pure; the fetch is tools/swpc/srs-build.ts.
//
// SRS: "I. Regions with Sunspots. Locations Valid at DD/2400Z", one line per region,
//   Nmbr Location  Lo  Area  Z   LL   NN Mag Type
//   0486 S16E18   283  2180 Fkc  19   74 Beta-Gamma-Delta
// (heliographic latitude and distance from the central meridian as seen from Earth, Carrington longitude, area in
// millionths of the solar hemisphere corrected for foreshortening, McIntosh class, longitudinal extent in degrees,
// number of spots). The issue of day D holds the regions at 24:00 UTC of D-1, i.e. 00:00 UTC of D.
// DSD: "2003 10 28  ..." (from 1997) or "28 Oct 03 ..." (1994..1996): date, 10.7 cm flux, SESC sunspot number, ...

import { gunzipSync } from "node:zlib";
import type { SrsRegion, SrsYearFile } from "../../src/core/spaceweather/types.ts";

export const SWPC_FTP = "ftp://ftp.swpc.noaa.gov/pub";
/** The first year the warehouse holds SRS for. */
export const SRS_FIRST_YEAR = 1996;
export const SRS_CREDIT =
  "Solar region summaries and the SESC sunspot number from NOAA Space Weather Prediction Center (SWPC), prepared jointly with the U.S. Air Force";

/** Where a finished year is: one SRS archive and one DSD file. */
export function yearUrls(year: number): { srs: string; dsd: string } {
  return {
    srs: `${SWPC_FTP}/warehouse/${year}/${year}_SRS.tar.gz`,
    dsd: `${SWPC_FTP}/warehouse/${year}/${year}_DSD.txt`,
  };
}

/** The current (unfinished) year: a folder of daily SRS files and quarterly DSD files. */
export function currentYearUrls(year: number): { srsDir: string; dsd: string[] } {
  return {
    srsDir: `${SWPC_FTP}/warehouse/${year}/SRS/`,
    dsd: [1, 2, 3, 4].map((q) => `${SWPC_FTP}/indices/old_indices/${year}Q${q}_DSD.txt`),
  };
}

/** File names in an FTP directory listing (`ls -l` lines, or bare names). */
export function listingNames(body: string): string[] {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim().split(/\s+/).at(-1) ?? "")
    .filter((n) => n.length > 0);
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const two = (n: number) => String(n).padStart(2, "0");

/** The issue date (YYYY-MM-DD) and the sunspot regions of one SRS report, or null when it is not one. */
export function parseSrs(text: string): { date: string; regions: SrsRegion[] } | null {
  const issued = text.match(/^:Issued:\s+(\d{4})\s+([A-Za-z]{3})\s+(\d{1,2})\s/m);
  if (!issued) return null;
  const month = MONTHS.indexOf(issued[2]!.toUpperCase()) + 1;
  if (month === 0) return null;
  const date = `${issued[1]}-${two(month)}-${two(Number(issued[3]))}`;
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^I\.\s+REGIONS WITH SUNSPOTS/i.test(l.trim()));
  if (start < 0) return null;
  const regions: SrsRegion[] = [];
  for (const raw of lines.slice(start + 1)) {
    const l = raw.trim();
    if (/^(IA|II)\./i.test(l)) break;
    const m = l.match(
      /^(\d{4,5})\s+([NS])(\d\d)([EW])(\d\d\d?)\s+(\d{1,3})\s+(\d{1,5})\s+\S{3}\s+(\d{1,3})\s+(\d{1,3})\b/i,
    );
    if (!m) continue;
    const lat = Number(m[3]) * (m[2]!.toUpperCase() === "S" ? -1 : 1);
    const cmd = Number(m[5]) * (m[4]!.toUpperCase() === "E" ? -1 : 1);
    regions.push([Number(m[1]), lat, cmd, Number(m[7]), Number(m[8]), Number(m[9])]);
  }
  regions.sort((a, b) => a[0] - b[0]);
  return { date, regions };
}

/** Each day's SESC sunspot number in a DSD file (both layouts); missing values are left out. */
export function parseDsd(text: string): Array<{ date: string; ssn: number }> {
  const out: Array<{ date: string; ssn: number }> = [];
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    let date: string;
    let rest: string[];
    let m = l.match(/^(\d{4})\s+(\d\d)\s+(\d\d)\s+(.*)$/);
    if (m) {
      date = `${m[1]}-${m[2]}-${m[3]}`;
      rest = m[4]!.split(/\s+/);
    } else {
      m = l.match(/^(\d\d)\s+([A-Za-z]{3})\s+(\d\d)\s+(.*)$/);
      if (!m) continue;
      const month = MONTHS.indexOf(m[2]!.toUpperCase()) + 1;
      if (month === 0) continue;
      const yy = Number(m[3]);
      date = `${yy < 50 ? 2000 + yy : 1900 + yy}-${two(month)}-${m[1]}`;
      rest = m[4]!.split(/\s+/);
    }
    const ssn = Number(rest[1]);
    if (!/^\d+$/.test(rest[1] ?? "") || !Number.isFinite(ssn)) continue;
    out.push({ date, ssn });
  }
  return out;
}

/** The regular files of a gzipped ustar archive, by name. */
export function untarGz(gz: Uint8Array): Map<string, string> {
  const tar = gunzipSync(gz);
  const out = new Map<string, string>();
  let p = 0;
  while (p + 512 <= tar.length) {
    const header = tar.subarray(p, p + 512);
    if (header.every((b) => b === 0)) break;
    const str = (a: number, n: number) =>
      Buffer.from(header.subarray(a, a + n))
        .toString("latin1")
        .replace(/\0.*$/s, "");
    const name = str(0, 100);
    const size = parseInt(str(124, 12).trim() || "0", 8);
    const type = str(156, 1);
    p += 512;
    if (type === "0" || type === "") out.set(name, Buffer.from(tar.subarray(p, p + size)).toString("latin1"));
    p += Math.ceil(size / 512) * 512;
  }
  return out;
}

/** One year's file from its SRS reports and DSD texts; days sorted, a day present when either source has it. */
export function buildSrsYear(
  year: number,
  srsTexts: string[],
  dsdTexts: string[],
  meta: { retrieved: string; source: string },
): SrsYearFile {
  const regions = new Map<string, SrsRegion[]>();
  for (const t of srsTexts) {
    const r = parseSrs(t);
    if (r && r.date.startsWith(`${year}-`)) regions.set(r.date, r.regions);
  }
  const ssn = new Map<string, number>();
  for (const t of dsdTexts) for (const d of parseDsd(t)) if (d.date.startsWith(`${year}-`)) ssn.set(d.date, d.ssn);
  const days = [...new Set([...regions.keys(), ...ssn.keys()])].sort();
  return {
    year,
    credit: SRS_CREDIT,
    source: meta.source,
    retrieved: meta.retrieved,
    days: days.map((date) => ({ date, ssn: ssn.get(date) ?? null, regions: regions.get(date) ?? null })),
  };
}
