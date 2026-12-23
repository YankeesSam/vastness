// T-287 (VN-SCN-031): public/spaceweather/hcs.bin, the Sun's magnetic field at the source surface (WSO, tools/wso): one
// map a Carrington rotation, laid end to end. Header "VHCS", version, first rotation, rotations (uint32 little-endian),
// then a signed byte a value, by column (Carrington longitude 360, 355 .. 5) and north to south within it. Pure.

/** Longitudes a rotation (every 5 degrees) and latitudes a longitude (equal steps of sine latitude, north first). */
export const HCS_COLUMNS = 72;
export const HCS_ROWS = 30;
/** Sine of the latitude of a (fractional) row. */
export const rowSine = (row: number): number => (14.5 - row) / 15;

/** "VHCS" little-endian. */
export const HCS_MAGIC = 0x53434856;
export const HCS_VERSION = 1;
const HEADER = 16;
const MISSING = -128;
/** The field at full scale of the file, microtesla: stronger values are held to it (only the sign matters far off). */
const FULL = 127 * 127 * 0.005;

export interface HcsMaps {
  /** The first Carrington rotation. */
  first: number;
  /** Rotations. */
  count: number;
  /** Radial field, microtesla (outward positive), HCS_ROWS per column, NaN where not observed. */
  field: Float32Array;
}

/** One signed byte a value, its square root scaled, so the values near zero that place the neutral line stay fine. */
export function encodeHcs(m: HcsMaps): ArrayBuffer {
  const buf = new ArrayBuffer(HEADER + m.field.length);
  const dv = new DataView(buf);
  dv.setUint32(0, HCS_MAGIC, true);
  dv.setUint32(4, HCS_VERSION, true);
  dv.setUint32(8, m.first, true);
  dv.setUint32(12, m.count, true);
  m.field.forEach((b, i) => {
    const q = Math.round(127 * Math.sqrt(Math.min(1, Math.abs(b) / FULL)));
    dv.setInt8(HEADER + i, Number.isNaN(b) ? MISSING : b < 0 ? -q : q);
  });
  return buf;
}

export function decodeHcs(buf: ArrayBuffer): HcsMaps {
  if (buf.byteLength < HEADER) throw new Error("hcs: file too short");
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== HCS_MAGIC) throw new Error("hcs: not a current sheet file");
  const version = dv.getUint32(4, true);
  if (version !== HCS_VERSION) throw new Error(`hcs: version ${version}, expected ${HCS_VERSION}`);
  const first = dv.getUint32(8, true);
  const count = dv.getUint32(12, true);
  const n = count * HCS_COLUMNS * HCS_ROWS;
  if (buf.byteLength !== HEADER + n) throw new Error("hcs: size does not match");
  const field = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = dv.getInt8(HEADER + i);
    field[i] = q === MISSING ? NaN : Math.sign(q) * (q / 127) ** 2 * FULL;
  }
  return { first, count, field };
}
