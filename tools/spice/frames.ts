// T-106: the fixed rotations between the inertial frames C-kernels are written in and the app's frame, the ecliptic
// of J2000 (SPICE's ECLIPJ2000, Horizons' ECLIPTIC with ICRF, ADR-0003). The definitions are SPICE's built-in ones
// (CHGIRF): ECLIPJ2000 is J2000 turned about x by the IAU 1976 obliquity 84381.448"; B1950 is J2000 turned by the
// FK4 to FK5 Euler angles; ECLIPB1950 is B1950 turned about x by 84404.836". Matrices are row-major 3x3.

import { FRAME } from "./ck.ts";

const ARCSEC = Math.PI / (180 * 3600);

/** SPICE's ROTATE: the frame rotation by `angle` about axis 1, 2 or 3. */
function rotate(angle: number, axis: 1 | 2 | 3): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 1) return [1, 0, 0, 0, c, s, 0, -s, c];
  if (axis === 2) return [c, 0, -s, 0, 1, 0, s, 0, c];
  return [c, s, 0, -s, c, 0, 0, 0, 1];
}

export function mxm(a: ArrayLike<number>, b: ArrayLike<number>, out: Float64Array = new Float64Array(9)): Float64Array {
  const r = new Float64Array(9);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      r[3 * i + j] = a[3 * i]! * b[j]! + a[3 * i + 1]! * b[3 + j]! + a[3 * i + 2]! * b[6 + j]!;
  out.set(r);
  return out;
}

export function transpose(a: ArrayLike<number>, out: Float64Array = new Float64Array(9)): Float64Array {
  const r = Float64Array.of(a[0]!, a[3]!, a[6]!, a[1]!, a[4]!, a[7]!, a[2]!, a[5]!, a[8]!);
  out.set(r);
  return out;
}

/** Frame rotations applied in order (each turns the frame further), as one matrix from the base frame. */
function chain(...steps: [number, 1 | 2 | 3][]): Float64Array {
  let m: Float64Array = Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
  for (const [arcsec, axis] of steps) m = mxm(rotate(arcsec * ARCSEC, axis), m);
  return m;
}

const J2000_TO_ECLIPJ2000 = chain([84381.448, 1]);
const J2000_TO_B1950 = chain([1153.0406620033, 3], [-1002.26108439117, 2], [1152.84248596724, 3]);
const B1950_TO_ECLIPB1950 = chain([84404.836, 1]);

/** The rotation taking ECLIPJ2000 vectors to the built-in frame `id`. */
export function fromEclipJ2000(id: number): Float64Array {
  const eclToJ = transpose(J2000_TO_ECLIPJ2000);
  switch (id) {
    case FRAME.ECLIPJ2000:
      return Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1);
    case FRAME.J2000:
      return eclToJ;
    case FRAME.B1950:
      return mxm(J2000_TO_B1950, eclToJ);
    case FRAME.ECLIPB1950:
      return mxm(B1950_TO_ECLIPB1950, mxm(J2000_TO_B1950, eclToJ));
    default:
      throw new Error(`frame ${id} is not a built-in inertial frame read here`);
  }
}
