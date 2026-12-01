import { AU_KM, BODIES } from "../constants.ts";
import { J2000_JD, SECONDS_PER_DAY } from "../time/scales.ts";

// T-105 (VN-EXT-010): the small-body cloud's file format (public/smallbodies/mpc.bin) and its Kepler propagation, the
// CPU twin of the vertex shader (src/scene/smallbodies). Little-endian:
//
//   0 "VNSB"  4 u32 version 1  8 u32 count n  12 u32 0  16 f64 epoch (TDB s since J2000)  24..31 zero
//   then columns of n: f32 semi-major axis (au); u16 eccentricity (1/65536); u16 inclination (pi/65536);
//   u16 node, u16 argument of perihelion, u16 mean anomaly at the epoch (2 pi/65536 each); u8 population
//
// Objects are ordered so that any prefix holds every population in proportion, its brightest first (quality tiers draw
// a prefix). Orbits are heliocentric ecliptic J2000; the positions are Kepler's, not Horizons'.

export const POPULATIONS = [
  { key: "main", name: "Main belt", colour: "#b8a88a" },
  { key: "hilda", name: "Hildas", colour: "#e0a24a" },
  { key: "trojan", name: "Jupiter Trojans", colour: "#7fbf6a" },
  { key: "neo", name: "Near-Earth", colour: "#e0605a" },
  { key: "kuiper", name: "Kuiper belt and beyond", colour: "#6fa8dc" },
  { key: "other", name: "Centaurs and others", colour: "#b084cc" },
] as const;

export const SMALL_BODIES_VERSION = 1;
const HEADER = 32;
const MAGIC = 0x42534e56; // "VNSB"

/** Angles in radians, a in au, M at the file's epoch. */
export interface SmallBody {
  a: number;
  e: number;
  i: number;
  node: number;
  peri: number;
  m: number;
  pop: number;
}

const TAU = 2 * Math.PI;
const turn = (x: number): number => Math.round((((x % TAU) + TAU) % TAU) * (65536 / TAU)) % 65536;

export function packSmallBodies(list: readonly SmallBody[], epoch: number): Uint8Array {
  const n = list.length;
  const out = new Uint8Array(HEADER + 15 * n);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, SMALL_BODIES_VERSION, true);
  dv.setUint32(8, n, true);
  dv.setFloat64(16, epoch, true);
  list.forEach((b, k) => {
    if (!(b.e >= 0 && b.e < 1) || !(b.a > 0) || !(b.i >= 0 && b.i <= Math.PI)) throw new RangeError(`bad orbit ${k}`);
    dv.setFloat32(HEADER + 4 * k, b.a, true);
    const u16 = (col: number, v: number) => dv.setUint16(HEADER + 4 * n + 2 * (col * n + k), v, true);
    u16(0, Math.min(65535, Math.round(b.e * 65536)));
    u16(1, Math.min(65535, Math.round((b.i / Math.PI) * 65536)));
    u16(2, turn(b.node));
    u16(3, turn(b.peri));
    u16(4, turn(b.m));
    out[HEADER + 14 * n + k] = b.pop;
  });
  return out;
}

export interface SmallBodies {
  n: number;
  epoch: number;
  /** a (km), e, M at the epoch (rad), mean motion (rad/s): 4 per object. */
  orbit: Float32Array;
  /** Unit vectors to perihelion and 90 degrees on, in the ecliptic frame: 6 per object. */
  axes: Float32Array;
  pop: Uint8Array;
}

/** Reads the file and works out each orbit's axes. Throws on a file that is not one. */
export function readSmallBodies(buf: ArrayBuffer): SmallBodies {
  const dv = new DataView(buf);
  if (buf.byteLength < HEADER || dv.getUint32(0, true) !== MAGIC) throw new RangeError("not a small-body file");
  if (dv.getUint32(4, true) !== SMALL_BODIES_VERSION) throw new RangeError("unknown small-body file version");
  const n = dv.getUint32(8, true);
  if (buf.byteLength !== HEADER + 15 * n) throw new RangeError("small-body file has the wrong length");
  const orbit = new Float32Array(4 * n);
  const axes = new Float32Array(6 * n);
  const gm = BODIES[10].gmKm3S2;
  for (let k = 0; k < n; k++) {
    const u16 = (col: number) => dv.getUint16(HEADER + 4 * n + 2 * (col * n + k), true);
    const a = dv.getFloat32(HEADER + 4 * k, true) * AU_KM;
    orbit[4 * k] = a;
    orbit[4 * k + 1] = u16(0) / 65536;
    orbit[4 * k + 2] = (u16(4) / 65536) * TAU;
    orbit[4 * k + 3] = Math.sqrt(gm / (a * a * a));
    const i = (u16(1) / 65536) * Math.PI;
    const node = (u16(2) / 65536) * TAU;
    const w = (u16(3) / 65536) * TAU;
    const cn = Math.cos(node);
    const sn = Math.sin(node);
    const ci = Math.cos(i);
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    axes[6 * k] = cn * cw - sn * sw * ci;
    axes[6 * k + 1] = sn * cw + cn * sw * ci;
    axes[6 * k + 2] = sw * Math.sin(i);
    axes[6 * k + 3] = -cn * sw - sn * cw * ci;
    axes[6 * k + 4] = -sn * sw + cn * cw * ci;
    axes[6 * k + 5] = cw * Math.sin(i);
  }
  return { n, epoch: dv.getFloat64(16, true), orbit, axes, pop: new Uint8Array(buf, HEADER + 14 * n, n) };
}

/** Newton steps for Kepler's equation, as in the shader. */
export const KEPLER_STEPS = 8;

/** Heliocentric ecliptic position (km) of object k at TDB time t, as the vertex shader works it out. */
export function smallBodyPosition(s: SmallBodies, k: number, t: number, out: Float64Array): void {
  const a = s.orbit[4 * k]!;
  const e = s.orbit[4 * k + 1]!;
  let m = s.orbit[4 * k + 2]! + s.orbit[4 * k + 3]! * (t - s.epoch);
  m -= TAU * Math.floor(m / TAU + 0.5);
  let E = m + 0.85 * e * Math.sign(m);
  for (let j = 0; j < KEPLER_STEPS; j++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e);
  const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  for (let c = 0; c < 3; c++) out[c] = x * s.axes[6 * k + c]! + y * s.axes[6 * k + 3 + c]!;
}

/** The Julian date (TT, taken as TDB: under 2 ms apart) of an MPC packed epoch such as K2669 (2026-06-09). */
export function packedEpochJd(p: string): number {
  const d = (c: string): number => (c >= "0" && c <= "9" ? Number(c) : c.charCodeAt(0) - 55);
  if (!/^[IJK]\d\d[1-9A-C][1-9A-V]$/.test(p)) throw new RangeError(`bad packed epoch "${p}"`);
  const year = 100 * d(p[0]!) + Number(p.slice(1, 3));
  return Date.UTC(year, d(p[3]!) - 1, d(p[4]!)) / 86_400_000 + 2_440_587.5;
}

export const epochSeconds = (jd: number): number => (jd - J2000_JD) * SECONDS_PER_DAY;
