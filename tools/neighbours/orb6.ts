// T-180 (VN-EXT-032): the Sixth Catalog of Orbits of Visual Binary Stars (WDS ORB6, http://www.astro.gsu.edu/wds/orb6/):
// its orbit lines (orb6orbits.txt, fixed columns, orb6format.txt) and its ephemeris lines (orb6ephem.txt, theta and
// rho for five years). Units are converted to those of src/core/binaries.ts: period and periastron in Besselian
// years, semi-major axis in arcseconds. Pure: no I/O.

import { BESSELIAN_YEAR_DAYS, JD_B1900, type VisualOrbit } from "../../src/core/binaries.ts";

export const ORB6_ORBITS = "http://www.astro.gsu.edu/wds/orb6/orb6orbits.txt";
export const ORB6_EPHEM = "http://www.astro.gsu.edu/wds/orb6/orb6ephem.txt";

export interface Orb6Orbit extends VisualOrbit {
  /** WDS designation, e.g. "06451-1643". */
  readonly wds: string;
  /** Discoverer designation and components, e.g. "AGC   1AB" (spaces as in the catalogue). */
  readonly pair: string;
  /** Orbit grade, 1 (definitive) to 5 (indeterminate); 7, 8, 9 for incomplete, interferometric, astrometric. */
  readonly grade: number;
  /** Reference code, e.g. "BdH2017". */
  readonly ref: string;
  /** The catalogue's J2000 position of the pair, degrees. */
  readonly raDeg: number;
  readonly decDeg: number;
}

/** Columns as orb6format.txt gives them (1-based start, width). */
const col = (line: string, start: number, width: number): string => line.slice(start - 1, start - 1 + width);
const num = (s: string): number => (s.trim() === "" || s.trim() === "." ? NaN : Number(s));

/** Besselian year of a Julian date. */
const byOfJd = (jd: number): number => 1900 + (jd - JD_B1900) / BESSELIAN_YEAR_DAYS;

/** One orbit line, or null where an element the position needs is missing. */
export function parseOrbitLine(line: string): Orb6Orbit | null {
  const p = num(col(line, 81, 12));
  const pu = col(line, 93, 1);
  const a = num(col(line, 106, 9));
  const au = col(line, 115, 1);
  const t = num(col(line, 163, 12));
  const tu = col(line, 175, 1);
  const m = /^(\d\d)(\d\d)(\d\d\.\d\d)([+-])(\d\d)(\d\d)(\d\d\.\d)/.exec(line);
  const o = {
    raDeg: m ? 15 * (Number(m[1]) + Number(m[2]) / 60 + Number(m[3]) / 3600) : NaN,
    decDeg: m ? (m[4] === "-" ? -1 : 1) * (Number(m[5]) + Number(m[6]) / 60 + Number(m[7]) / 3600) : NaN,
    wds: col(line, 20, 10).trim(),
    pair: col(line, 31, 14).trimEnd(),
    periodYr: pu === "d" ? p / BESSELIAN_YEAR_DAYS : pu === "c" ? p * 100 : pu === "y" ? p : NaN,
    aArcsec: au === "m" ? a / 1000 : au === "M" ? a * 60 : au === "a" ? a : NaN,
    iDeg: num(col(line, 126, 8)),
    nodeDeg: num(col(line, 144, 8)),
    tPeriYr:
      tu === "d"
        ? byOfJd(t + 2_400_000)
        : tu === "m"
          ? byOfJd(t + 2_400_000.5)
          : tu === "j"
            ? t // a Julian year (Luhman 16, Bdi2024); the catalogue's own ephemeris takes it as a year like "y", 0.6 day apart
            : tu === "c"
              ? t * 100
              : tu === "y"
                ? t
                : NaN,
    e: num(col(line, 188, 8)),
    omegaDeg: num(col(line, 206, 8)),
    grade: num(col(line, 234, 1)),
    ref: col(line, 238, 8).trim(),
  };
  const need = [o.periodYr, o.aArcsec, o.iDeg, o.nodeDeg, o.tPeriYr, o.e, o.omegaDeg];
  return need.every(Number.isFinite) ? o : null;
}

/** Every complete orbit in an orb6orbits.txt text (header and incomplete lines skipped). */
export function parseOrbits(text: string): Orb6Orbit[] {
  return text
    .split("\n")
    .filter((l) => /^\d{6}\.\d\d[+-]\d{6}/.test(l))
    .flatMap((l) => parseOrbitLine(l) ?? []);
}

export interface Orb6Ephemeris {
  wds: string;
  pair: string;
  ref: string;
  /** The years the columns are for (from the header), and theta (deg) and rho (arcsec) at each; NaN where blank. */
  rows: { epochYr: number; thetaDeg: number; rhoArcsec: number }[];
}

/** An orb6ephem.txt text: the header gives the five epochs. */
export function parseEphemeris(text: string): Orb6Ephemeris[] {
  const lines = text.split("\n");
  const epochs = (lines.find((l) => /^\s+\d{4}\.\d\s+\d{4}\.\d/.test(l)) ?? "").trim().split(/\s+/).map(Number);
  return lines
    .filter((l) => /^\d{5}[+-]\d{4} /.test(l))
    .map((l) => {
      const rest = l.slice(25).trim().split(/\s+/);
      return {
        wds: l.slice(0, 10),
        pair: l.slice(11, 25).trimEnd(),
        ref: rest[1]!,
        rows: epochs.map((epochYr, k) => ({
          epochYr,
          thetaDeg: num(rest[2 + 2 * k]!),
          rhoArcsec: num(rest[3 + 2 * k]!),
        })),
      };
    });
}
