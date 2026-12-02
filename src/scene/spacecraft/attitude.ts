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

/**
 * T-106 (VN-EXT-011): a measured attitude as the model's rotation in the scene. q (w, x, y, z) is the C-kernel's
 * rotation from ecliptic J2000 to the body frame (SPICE order, src/core/attitude/track.ts); turn16 the fixed turn from
 * model to body axes (column-major, as `attitude` writes it). Writes model -> scene into the upper-left 3x3 of the
 * column-major out16: S C^T F, S the ecliptic-to-scene axes of src/core/frames.ts, (x, y, z) -> (x, z, -y).
 */
export function measuredAttitude(q: Vec, turn16: Vec, out16: { [i: number]: number }): void {
  const qw = q[0]!;
  const qx = q[1]!;
  const qy = q[2]!;
  const qz = q[3]!;
  // C^T (body -> ecliptic), row-major
  m[0] = 1 - 2 * (qy * qy + qz * qz);
  m[1] = 2 * (qx * qy + qw * qz);
  m[2] = 2 * (qx * qz - qw * qy);
  m[3] = 2 * (qx * qy - qw * qz);
  m[4] = 1 - 2 * (qx * qx + qz * qz);
  m[5] = 2 * (qy * qz + qw * qx);
  m[6] = 2 * (qx * qz + qw * qy);
  m[7] = 2 * (qy * qz - qw * qx);
  m[8] = 1 - 2 * (qx * qx + qy * qy);
  for (let c = 0; c < 3; c++) {
    // column c of C^T F, in ecliptic axes
    for (let r = 0; r < 3; r++)
      w[r] = m[3 * r]! * turn16[4 * c]! + m[3 * r + 1]! * turn16[4 * c + 1]! + m[3 * r + 2]! * turn16[4 * c + 2]!;
    out16[4 * c] = w[0]!;
    out16[4 * c + 1] = w[2]!;
    out16[4 * c + 2] = -w[1]!;
  }
}
