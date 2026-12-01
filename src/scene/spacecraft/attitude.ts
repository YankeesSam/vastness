// VN-CAT-006: the conventional attitude of a spacecraft model: one model axis held on its target, a second turned as
// near its own target as that allows. Pure: no three.js, allocates nothing.

type Vec = ArrayLike<number>;

const m = new Float64Array(9);
const w = new Float64Array(9);

/** Right-handed orthonormal columns (a, b made perpendicular to a, a x b) into out; any b when it is along a. */
function frame(a: Vec, b: Vec, out: Float64Array): boolean {
  const la = Math.hypot(a[0]!, a[1]!, a[2]!);
  if (!(la > 0)) return false;
  const x = a[0]! / la;
  const y = a[1]! / la;
  const z = a[2]! / la;
  let bx = b[0]!;
  let by = b[1]!;
  let bz = b[2]!;
  const lb = Math.hypot(bx, by, bz);
  for (let pass = 0; ; pass++) {
    const d = bx * x + by * y + bz * z;
    bx -= d * x;
    by -= d * y;
    bz -= d * z;
    const l = Math.hypot(bx, by, bz);
    if (l > 1e-6 * (pass === 0 ? lb : 1)) {
      bx /= l;
      by /= l;
      bz /= l;
      break;
    }
    // along a (or zero): the coordinate axis least along it
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);
    bx = ax <= ay && ax <= az ? 1 : 0;
    by = bx === 0 && ay <= az ? 1 : 0;
    bz = bx === 0 && by === 0 ? 1 : 0;
  }
  out[0] = x;
  out[1] = y;
  out[2] = z;
  out[3] = bx;
  out[4] = by;
  out[5] = bz;
  out[6] = y * bz - z * by;
  out[7] = z * bx - x * bz;
  out[8] = x * by - y * bx;
  return true;
}

/**
 * The rotation (column-major 3x3 in the upper left of a column-major 4x4, whose other elements are left alone) taking
 * model axis `primary` onto direction `to1` and `secondary` as near `to2` as that allows. False (nothing written) when
 * a primary vector is zero.
 */
export function attitude(primary: Vec, secondary: Vec, to1: Vec, to2: Vec, out16: { [i: number]: number }): boolean {
  if (!frame(primary, secondary, m) || !frame(to1, to2, w)) return false;
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 3; r++) out16[4 * c + r] = w[r]! * m[c]! + w[3 + r]! * m[3 + c]! + w[6 + r]! * m[6 + c]!;
  return true;
}
