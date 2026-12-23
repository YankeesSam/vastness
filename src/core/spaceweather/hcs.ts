// T-287, T-288 (VN-SCN-031): the heliospheric current sheet. The Sun's magnetic field at the source surface (2.5 solar
// radii, WSO's potential-field model, one map a Carrington rotation) points outward on one side of its neutral line
// and inward on the other. The solar wind carries that line straight out while the Sun turns beneath it, so it draws
// a wavy, spiralling sheet. Here: its neutral line, the sheet's surface, and the times Earth crosses it.
//
// The maps end to end are one strip: column c = 72 x (rotation - first) + (360 - Carrington longitude) / 5, so c grows
// with the time its longitude faces Earth. A column is used for the half rotation either side of that moment.
// The wind blows at one speed (DEFAULT_WIND_KMS, a typical 400 km/s) from the Sun's centre; the real speed varies from
// about 300 to 800 km/s, so a real crossing can come a day or two from the one given here. Past the last whole
// rotation measured, that rotation is repeated and the app says so. Pure: no three.js or DOM.

import { AU_KM } from "../constants";
import { boundary } from "../heliosphere";
import { bodyToEcliptic } from "../rotation";
import { jdTdb, tdbFromJd } from "../time/scales";
import { HCS_COLUMNS, HCS_ROWS, rowSine, type HcsMaps } from "./hcsfile";
import { DEFAULT_WIND_KMS } from "./particles";
import { earthDirection, SUN_SIDEREAL_DAYS } from "./sunimage";

const DEG = Math.PI / 180;
const DAY = 86_400;

/** How far out the sheet is drawn, AU: the heliopause's distance toward the nose (heliosphere.ts). */
export const HCS_REACH_AU = boundary("heliopause").noseAu;
const SPEED_AU_DAY = (DEFAULT_WIND_KMS * DAY) / AU_KM;
export const HCS_SPEED_AU_DAY = SPEED_AU_DAY;
/** The Sun's turn, radians a day (IAU prime meridian). */
export const SUN_SPIN = (2 * Math.PI) / SUN_SIDEREAL_DAYS;
/** Mean time between a longitude's passages across the middle of the disc seen from Earth, days. */
export const CARRINGTON_DAYS = 27.2752316;

const M = new Float64Array(9);
const E = new Float64Array(3);

/** Carrington longitude (degrees, 0..360) and sine latitude, at TDB `te`, of an ecliptic unit direction, into out. */
function heliographic(dir: ArrayLike<number>, te: number, out: Float64Array): Float64Array {
  bodyToEcliptic(10, te, M);
  const x = M[0]! * dir[0]! + M[3]! * dir[1]! + M[6]! * dir[2]!;
  const y = M[1]! * dir[0]! + M[4]! * dir[1]! + M[7]! * dir[2]!;
  const lon = Math.atan2(y, x) / DEG;
  out[0] = lon < 0 ? lon + 360 : lon;
  out[1] = M[2]! * dir[0]! + M[5]! * dir[1]! + M[8]! * dir[2]!;
  return out;
}

const hg = new Float64Array(2);

/** `x` moved by whole turns to within half a turn of `near`. */
const nearTurn = (x: number, near: number): number => x + Math.round(near - x);

/** The Carrington rotation facing Earth at TDB t, with its fraction: 1642.0 as longitude 360 crosses the disc's middle. */
export function carringtonAt(t: number): number {
  heliographic(earthDirection(t, E), t, hg);
  // Meeus, Astronomical Algorithms, 29.1: good to a few hours, enough to choose the turn
  return nearTurn(1 - hg[0]! / 360, 1690 + (jdTdb(t) - 2444235.34) / CARRINGTON_DAYS);
}

/** The TDB time at which carringtonAt gives `cr`. */
export function carringtonTime(cr: number): number {
  let t = tdbFromJd(2444235.34 + (cr - 1690) * CARRINGTON_DAYS);
  for (let i = 0; i < 6; i++) t += (cr - carringtonAt(t)) * CARRINGTON_DAYS * DAY;
  return t;
}

/** The maps with what the app asks of them. */
export interface Hcs extends HcsMaps {
  /** Index of the last rotation with every longitude observed. */
  lastWhole: number;
  /** Where the record starts, and where it ends (after which the last whole rotation is repeated), TDB s. */
  start: number;
  end: number;
}

const observed = (m: HcsMaps, c: number): boolean =>
  c >= 0 && c < m.count * HCS_COLUMNS && !Number.isNaN(m.field[c * HCS_ROWS]!);

export function openHcs(m: HcsMaps): Hcs {
  let lastWhole = m.count - 1;
  const whole = (r: number) => {
    for (let k = 0; k < HCS_COLUMNS; k++) if (!observed(m, r * HCS_COLUMNS + k)) return false;
    return true;
  };
  while (lastWhole >= 0 && !whole(lastWhole)) lastWhole--;
  if (lastWhole < 0) throw new Error("hcs: no whole rotation");
  let last = m.count * HCS_COLUMNS - 1;
  while (!observed(m, last)) last--;
  return {
    ...m,
    lastWhole,
    start: carringtonTime(m.first),
    end: carringtonTime(m.first + (last + 1) / HCS_COLUMNS),
  };
}

/** The column read for column `c` of the strip: itself where observed, the last whole rotation's past the end, or -1. */
function sourceColumn(m: Hcs, c: number): number {
  if (observed(m, c)) return c;
  const from = m.lastWhole * HCS_COLUMNS;
  return c >= from ? from + ((c - from) % HCS_COLUMNS) : -1;
}

/** The field at a fractional column and a sine latitude (held to the outermost rows), or NaN where there is none. */
export function sheetField(m: Hcs, c: number, sine: number): number {
  const c0 = Math.floor(c);
  const a = sourceColumn(m, c0);
  const b = sourceColumn(m, c0 + 1);
  if (a < 0 || b < 0) return NaN;
  const row = Math.min(HCS_ROWS - 1, Math.max(0, 14.5 - 15 * sine));
  const r0 = Math.min(HCS_ROWS - 2, Math.floor(row));
  const fr = row - r0;
  const fc = c - c0;
  const at = (k: number) => m.field[k * HCS_ROWS + r0]! * (1 - fr) + m.field[k * HCS_ROWS + r0 + 1]! * fr;
  return at(a) * (1 - fc) + at(b) * fc;
}

/**
 * The neutral line over columns c0 to c1 as segments, four numbers each: column and sine latitude of both ends, with
 * outward field on the left going from the first end to the second (column to the right, latitude up). Marching
 * squares on the maps' own grid; where a cell is crossed twice its mean decides which corners join.
 */
export function neutralSegments(m: Hcs, c0: number, c1: number): Float64Array {
  const out: number[] = [];
  const px = [0, 0, 0, 0];
  const py = [0, 0, 0, 0];
  for (let c = c0; c < c1; c++) {
    const a = sourceColumn(m, c);
    const b = sourceColumn(m, c + 1);
    if (a < 0 || b < 0) continue;
    for (let r = 0; r < HCS_ROWS - 1; r++) {
      const nw = m.field[a * HCS_ROWS + r]!;
      const sw = m.field[a * HCS_ROWS + r + 1]!;
      const ne = m.field[b * HCS_ROWS + r]!;
      const se = m.field[b * HCS_ROWS + r + 1]!;
      const kind = (nw >= 0 ? 8 : 0) | (ne >= 0 ? 4 : 0) | (se >= 0 ? 2 : 0) | (sw >= 0 ? 1 : 0);
      if (kind === 0 || kind === 15) continue;
      // where the line meets each side: 0 north, 1 east, 2 south, 3 west
      px[0] = c + nw / (nw - ne);
      py[0] = rowSine(r);
      px[1] = c + 1;
      py[1] = rowSine(r + ne / (ne - se));
      px[2] = c + sw / (sw - se);
      py[2] = rowSine(r + 1);
      px[3] = c;
      py[3] = rowSine(r + nw / (nw - sw));
      // the cases below name each piece with outward field on its right: turned about here
      const add = (i: number, j: number) => out.push(px[j]!, py[j]!, px[i]!, py[i]!);
      const middle = nw + ne + se + sw >= 0;
      switch (kind) {
        case 1: // only the south-west corner is outward
          add(3, 2);
          break;
        case 2:
          add(2, 1);
          break;
        case 3:
          add(3, 1);
          break;
        case 4:
          add(1, 0);
          break;
        case 6:
          add(2, 0);
          break;
        case 7:
          add(3, 0);
          break;
        case 8:
          add(0, 3);
          break;
        case 9:
          add(0, 2);
          break;
        case 11:
          add(0, 1);
          break;
        case 12:
          add(1, 3);
          break;
        case 13:
          add(1, 2);
          break;
        case 14:
          add(2, 3);
          break;
        case 5: // north-east and south-west outward
          if (middle) {
            add(3, 0);
            add(1, 2);
          } else {
            add(3, 2);
            add(1, 0);
          }
          break;
        default: // 10: north-west and south-east outward
          if (middle) {
            add(0, 1);
            add(2, 3);
          } else {
            add(0, 3);
            add(2, 1);
          }
      }
    }
  }
  return Float64Array.from(out);
}

interface Crossings {
  /** Outward field at the northernmost row. */
  north: boolean;
  /** Sine latitudes where the field changes sign down a column, north first. */
  at: number[];
}

function lineCrossings(m: Hcs, c: number): Crossings {
  const k = sourceColumn(m, c);
  const at: number[] = [];
  if (k < 0) return { north: false, at };
  for (let r = 0; r < HCS_ROWS - 1; r++) {
    const a = m.field[k * HCS_ROWS + r]!;
    const b = m.field[k * HCS_ROWS + r + 1]!;
    if (a >= 0 !== b >= 0) at.push(rowSine(r + a / (a - b)));
  }
  return { north: m.field[k * HCS_ROWS]! >= 0, at };
}

/** Steps along the wind a rotation. All strips step at the same moments, so neighbours share their vertices. */
const STEPS = 30;
const STEP_DAYS = CARRINGTON_DAYS / STEPS;

export interface SheetMesh {
  /**
   * Per vertex: longitude (rad) in the Sun's own axes at the time it left, sine latitude, and when it left (days from
   * `ref`). It is then at r = HCS_SPEED_AU_DAY x (now - left), at angle longitude + SUN_SPIN x left about the Sun's
   * pole from the prime meridian at `ref` (sheetPoint; the scene's shader does the same).
   */
  vertices: Float32Array;
  index: Uint32Array;
  ref: number;
}

/** The sheet as it can be seen from `marginDays` before to after TDB `ref`, out to HCS_REACH_AU. */
export function sheetMesh(m: Hcs, ref: number, marginDays: number): SheetMesh {
  const now = carringtonAt(ref);
  const half = 0.5;
  const back = (HCS_REACH_AU / SPEED_AU_DAY + marginDays) / CARRINGTON_DAYS;
  const c0 = Math.floor((now - back - half - m.first) * HCS_COLUMNS);
  const c1 = Math.ceil((now + marginDays / CARRINGTON_DAYS + half - m.first) * HCS_COLUMNS);
  const first = Math.max(0, c0);
  // whole turns taken off the column, so the angle stays small in float32
  const turn = HCS_COLUMNS * Math.round((c0 + c1) / 2 / HCS_COLUMNS);
  /** The step at which the cell from column c to c + 1 comes into use; it leaves STEPS later. */
  const begins = (c: number) =>
    Math.round(((m.first + (c + 0.5) / HCS_COLUMNS - now) * CARRINGTON_DAYS) / STEP_DAYS) - STEPS / 2;
  const xyz: number[] = [];
  const index: number[] = [];
  const vertex = (c: number, sine: number, step: number) => xyz.push(-(c - turn) * 5 * DEG, sine, step * STEP_DAYS);
  // two triangles on two edges, each an outward-on-the-left pair; front faces look to the outward field
  const join = (a: number, b: number) => index.push(a, b, a + 1, a + 1, b, b + 1);

  const seg = neutralSegments(m, first, c1);
  for (let i = 0; i < seg.length; i += 4) {
    const from = begins(Math.floor(Math.min(seg[i]!, seg[i + 2]!)));
    for (let k = 0; k <= STEPS; k++) {
      vertex(seg[i]!, seg[i + 1]!, from + k);
      vertex(seg[i + 2]!, seg[i + 3]!, from + k);
      const at = xyz.length / 3 - 2;
      if (k > 0) join(at - 2, at);
    }
  }

  // Behind the Sun a longitude passes from one rotation's map to the next, and the line jumps between them. Where both
  // cross a longitude equally often the jump is closed: across each cell as it changes, and between neighbours that
  // change a step apart.
  const edge = (c0: number, s0: number, k0: number, c1: number, s1: number, k1: number, flip: boolean) => {
    vertex(flip ? c1 : c0, flip ? s1 : s0, flip ? k1 : k0);
    vertex(flip ? c0 : c1, flip ? s0 : s1, flip ? k0 : k1);
    return xyz.length / 3 - 2;
  };
  for (let c = first; c + HCS_COLUMNS < c1; c++) {
    const next = c + HCS_COLUMNS;
    const [oldA, oldB, newA, newB] = [c, c + 1, next, next + 1].map((x) => lineCrossings(m, x)) as [
      Crossings,
      Crossings,
      Crossings,
      Crossings,
    ];
    const step = begins(next);
    const same = (a: Crossings, b: Crossings) => a.north === b.north && a.at.length === b.at.length;
    if (!same(oldB, newB)) continue;
    if (same(oldA, newA) && same(oldA, oldB))
      oldA.at.forEach((_, i) => {
        const flip = oldA.north !== (i % 2 === 0);
        const a = edge(c, oldA.at[i]!, step, c + 1, oldB.at[i]!, step, flip);
        const b = edge(c, newA.at[i]!, step, c + 1, newB.at[i]!, step, flip);
        join(a, b);
      });
    for (let k = step; k < begins(next + 1); k++)
      oldB.at.forEach((_, i) => {
        const flip = oldB.north !== (i % 2 === 0);
        const a = edge(c + 1, newB.at[i]!, k, c + 1, oldB.at[i]!, k, flip);
        const b = edge(c + 1, newB.at[i]!, k + 1, c + 1, oldB.at[i]!, k + 1, flip);
        join(a, b);
      });
  }
  return { vertices: Float32Array.from(xyz), index: Uint32Array.from(index), ref };
}

/** Where vertex k of the sheet is at TDB t: km from the Sun, ecliptic J2000; its distance (AU) is returned. */
export function sheetPoint(mesh: SheetMesh, k: number, t: number, out: Float64Array): number {
  bodyToEcliptic(10, mesh.ref, M);
  const left = mesh.vertices[3 * k + 2]!;
  const a = mesh.vertices[3 * k]! + SUN_SPIN * left;
  const z = mesh.vertices[3 * k + 1]!;
  const c = Math.sqrt(1 - z * z);
  const r = SPEED_AU_DAY * ((t - mesh.ref) / DAY - left);
  for (let i = 0; i < 3; i++)
    out[i] = r * AU_KM * (M[3 * i]! * c * Math.cos(a) + M[3 * i + 1]! * c * Math.sin(a) + M[3 * i + 2]! * z);
  return r;
}

/** The field in the wind at a place (km from the Sun, ecliptic J2000) at TDB t, or NaN where there is no map. */
export function fieldAt(m: Hcs, p: ArrayLike<number>, t: number): number {
  const r = Math.hypot(p[0]!, p[1]!, p[2]!);
  const te = t - ((r / AU_KM) * DAY) / SPEED_AU_DAY;
  // the turn is the one whose middle passage is nearest the time it left, found before hg is written again
  const near = carringtonAt(te);
  heliographic([p[0]! / r, p[1]! / r, p[2]! / r], te, hg);
  return sheetField(m, (nearTurn(1 - hg[0]! / 360, near) - m.first) * HCS_COLUMNS, hg[1]!);
}

const earthKm = new Float64Array(3);

/** The field in the wind reaching Earth (taken at 1 AU) at TDB t. */
export function fieldAtEarth(m: Hcs, t: number): number {
  earthDirection(t, earthKm);
  for (let i = 0; i < 3; i++) earthKm[i]! *= AU_KM;
  return fieldAt(m, earthKm, t);
}

export interface SectorCrossing {
  t: number;
  /** The field after it: outward (away from the Sun) or inward. */
  outward: boolean;
}

/** VN-SCN-031: when Earth passes through the sheet between two times, in order. */
export function sectorCrossings(m: Hcs, t0: number, t1: number): SectorCrossing[] {
  const out: SectorCrossing[] = [];
  const step = DAY / 6;
  let prev = fieldAtEarth(m, t0);
  for (let t = t0 + step; t <= t1; t += step) {
    const b = fieldAtEarth(m, t);
    if (b >= 0 !== prev >= 0 && !Number.isNaN(b) && !Number.isNaN(prev)) {
      let lo = t - step;
      let hi = t;
      while (hi - lo > 600) {
        const mid = (lo + hi) / 2;
        if (fieldAtEarth(m, mid) >= 0 === b >= 0) hi = mid;
        else lo = mid;
      }
      out.push({ t: hi, outward: b >= 0 });
    }
    prev = b;
  }
  return out;
}

/** How the time shown stands to the maps: before the first, within, or past the last (the last whole one repeated). */
export type HcsStanding = "before" | "measured" | "repeated";
export const hcsStanding = (m: Hcs, t: number): HcsStanding =>
  t < m.start ? "before" : t < m.end ? "measured" : "repeated";
