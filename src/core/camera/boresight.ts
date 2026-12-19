// T-258 (VN-CAM-007): ride along. The camera sits on the spacecraft and looks along an instrument's boresight, with the
// instrument's field of view as a frame; where the C-kernels have no image near the time shown, the option says why.
// Pure: no DOM or three.js; boresightView allocates nothing.

import type { PointingEntry, RideInstrument } from "../attitude/track";
import { formatUtc } from "../time/scales";

export interface RideView {
  /** Unit boresight, scene axes (y up: ecliptic (x, y, z) -> (x, z, -y)). */
  forward: Float64Array;
  /** Unit instrument +Y, scene axes: the screen's up. */
  up: Float64Array;
  /** Unit directions of the field of view's corners, scene axes, 3 per corner. */
  corners: Float64Array;
}

export function createRideView(corners: number): RideView {
  return { forward: new Float64Array(3), up: new Float64Array(3), corners: new Float64Array(3 * corners) };
}

const inst = new Float64Array(9);

/** Instrument vector (x, y, z) to a unit scene vector, by the ecliptic-to-instrument rotation in `inst`, into out. */
function toScene(x: number, y: number, z: number, out: Float64Array, at: number): void {
  // ecliptic = inst^T v
  const ex = inst[0]! * x + inst[3]! * y + inst[6]! * z;
  const ey = inst[1]! * x + inst[4]! * y + inst[7]! * z;
  const ez = inst[2]! * x + inst[5]! * y + inst[8]! * z;
  const n = Math.hypot(ex, ey, ez);
  out[at] = ex / n;
  out[at + 1] = ez / n;
  out[at + 2] = -ey / n;
}

/**
 * The view along an instrument: q (w, x, y, z) the pointing track's rotation from ecliptic J2000 to its frame (SPICE
 * order), the instrument's turn from that frame and its field of view (from its IK kernel).
 */
export function boresightView(q: ArrayLike<number>, ins: RideInstrument, out: RideView): RideView {
  const w = q[0]!;
  const x = q[1]!;
  const y = q[2]!;
  const z = q[3]!;
  // C = q2m(q), ecliptic -> pointing frame, row-major
  const c0 = 1 - 2 * (y * y + z * z);
  const c1 = 2 * (x * y - w * z);
  const c2 = 2 * (x * z + w * y);
  const c3 = 2 * (x * y + w * z);
  const c4 = 1 - 2 * (x * x + z * z);
  const c5 = 2 * (y * z - w * x);
  const c6 = 2 * (x * z - w * y);
  const c7 = 2 * (y * z + w * x);
  const c8 = 1 - 2 * (x * x + y * y);
  const t = ins.turn;
  for (let r = 0; r < 3; r++) {
    const a = t[r]![0]!;
    const b = t[r]![1]!;
    const d = t[r]![2]!;
    inst[3 * r] = a * c0 + b * c3 + d * c6;
    inst[3 * r + 1] = a * c1 + b * c4 + d * c7;
    inst[3 * r + 2] = a * c2 + b * c5 + d * c8;
  }
  const bs = ins.boresight;
  toScene(bs[0]!, bs[1]!, bs[2]!, out.forward, 0);
  toScene(0, 1, 0, out.up, 0);
  ins.corners.forEach((k, i) => toScene(k[0]!, k[1]!, k[2]!, out.corners, 3 * i));
  return out;
}

/** The full angle across a field of view's corners, radians (for the camera's field). */
export function fovSpan(ins: RideInstrument): number {
  let worst = 0;
  const [bx, by, bz] = ins.boresight as [number, number, number];
  const bn = Math.hypot(bx, by, bz);
  for (const [x, y, z] of ins.corners as [number, number, number][]) {
    const cos = (x * bx + y * by + z * bz) / (Math.hypot(x, y, z) * bn);
    worst = Math.max(worst, Math.acos(Math.min(1, cos)));
  }
  return 2 * worst;
}

const day = (t: number): string => formatUtc(t, 0).slice(0, 10);
const minute = (t: number): string => `${formatUtc(t, 0).slice(0, 16).replace("T", " ")} UTC`;

/**
 * Whether ride along is offered at t, and if not why: the craft has no camera pointing at all, t is outside every
 * C-kernel's images, or (with `nearest`, the time of the nearest image once the track is loaded) no image is within
 * the tolerance.
 */
export function rideOffer(
  name: string,
  p: PointingEntry | null | undefined,
  t: number,
  nearest?: number | null,
): { offered: boolean; text: string } {
  if (!p) return { offered: false, text: `No public instrument pointing for ${name}.` };
  const spans = p.spans.map(([a, b]) => `${day(a)} to ${day(b)}`).join(", ");
  const tol = p.tolerance_s;
  const inside = p.spans.some(([a, b]) => t >= a - tol && t <= b + tol);
  if (!inside) return { offered: false, text: `${name}'s camera pointing covers only ${spans}.` };
  if (nearest !== undefined && nearest !== null && Math.abs(nearest - t) > tol)
    return {
      offered: false,
      text: `No image within ${Math.round(tol / 60)} minutes of this time; the nearest was taken ${minute(nearest)}.`,
    };
  return { offered: true, text: `Along the camera's pointing at its images (each held ${Math.round(tol / 60)} min).` };
}
