// T-287 (VN-SCN-031): Wilcox Solar Observatory source-surface synoptic charts, one text file a Carrington rotation:
// the potential-field model's radial field (microtesla) at 2.5 solar radii ("Radial 250": radial boundary at the
// photosphere, no polar correction, the model WSO calls "probably the preferred choice overall"). Each longitude is a
// record "CTrrrr:lll" (rotation, Carrington longitude, 360 down to 5) followed by 30 values in equal steps of sine
// latitude from +14.5/15 to -14.5/15. A file ends with longitude 360 of the next rotation; a rotation still being
// observed lacks its last longitudes; one not begun holds a single line of text.

import { HCS_COLUMNS, HCS_ROWS, type HcsMaps } from "../../src/core/spaceweather/hcsfile.ts";

export const WSO_INDEX_URL = "http://wso.stanford.edu/synsourcel.html";
export const wsoUrl = (cr: number): string => `http://wso.stanford.edu/synoptic/WSO-R250.${cr}.txt`;
/** The first rotation of the unbroken record (May 1976; the list also holds CR 1614 alone). */
export const WSO_FIRST_CR = 1642;

/** The rotations the index page lists from WSO_FIRST_CR on, ascending. Throws on a gap. */
export function listedRotations(html: string): number[] {
  const found = new Set<number>();
  for (const m of html.matchAll(/WSO-R250\.(\d{4})\.txt/g)) found.add(Number(m[1]));
  const out = [...found].filter((n) => n >= WSO_FIRST_CR).sort((a, b) => a - b);
  out.forEach((n, i) => {
    if (n !== WSO_FIRST_CR + i) throw new Error(`wso: rotation ${WSO_FIRST_CR + i} is not in the list`);
  });
  return out;
}

/** One rotation's field, HCS_COLUMNS x HCS_ROWS by column (longitude 360, 355 .. 5), north first; NaN where absent. */
export function parseRotation(text: string, cr: number): Float64Array {
  const out = new Float64Array(HCS_COLUMNS * HCS_ROWS).fill(NaN);
  const parts = text.split(/CT(\d{4}):(\d{3})/);
  for (let i = 1; i + 2 < parts.length; i += 3) {
    const lon = Number(parts[i + 1]);
    if (Number(parts[i]) !== cr) continue; // the next rotation's first longitude
    if (!(lon >= 5 && lon <= 360 && lon % 5 === 0)) throw new Error(`wso: CR ${cr}: longitude ${lon}`);
    const v = parts[i + 2]!.trim().split(/\s+/).map(Number);
    if (v.length !== HCS_ROWS || v.some((x) => !Number.isFinite(x)))
      throw new Error(`wso: CR ${cr} longitude ${lon}: ${v.length} values, expected ${HCS_ROWS}`);
    out.set(v, ((360 - lon) / 5) * HCS_ROWS);
  }
  return out;
}

/** The rotations end to end; trailing rotations with nothing in them are dropped. */
export function joinRotations(first: number, fields: readonly Float64Array[]): HcsMaps {
  let n = fields.length;
  while (n > 0 && fields[n - 1]!.every(Number.isNaN)) n--;
  const field = new Float32Array(n * HCS_COLUMNS * HCS_ROWS);
  for (let i = 0; i < n; i++) field.set(fields[i]!, i * HCS_COLUMNS * HCS_ROWS);
  return { first, count: n, field };
}
