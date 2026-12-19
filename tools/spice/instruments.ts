// T-258 (VN-CAM-007): what a camera's field of view needs from the text kernels, following NAIF's "Frames Required
// Reading" (TK frames given by ANGLES or MATRIX, chained through their RELATIVE frames) and "Kernel Required
// Reading" for instrument kernels (GETFOV: INS<code>_FOV_FRAME, _FOV_SHAPE, _BORESIGHT, _FOV_BOUNDARY_CORNERS). No
// CSPICE. Matrices are row-major 3x3.

import { mxm, transpose } from "./frames.ts";
import { numbers, type KernelValue } from "./kernel.ts";

type Pool = Map<string, KernelValue[]>;

const string = (pool: Pool, name: string): string | null => {
  const v = pool.get(name)?.[0];
  return typeof v === "string" ? v : null;
};

/** SPICE's ROTATE: the frame rotation by `angle` (radians) about axis 1, 2 or 3. */
function rotate(angle: number, axis: number): number[] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  if (axis === 1) return [1, 0, 0, 0, c, s, 0, -s, c];
  if (axis === 2) return [c, 0, -s, 0, 1, 0, s, 0, c];
  if (axis === 3) return [c, s, 0, -s, c, 0, 0, 0, 1];
  throw new Error(`TK frame: axis ${axis}`);
}

const UNITS: Record<string, number> = {
  RADIANS: 1,
  DEGREES: Math.PI / 180,
  ARCMINUTES: Math.PI / 180 / 60,
  ARCSECONDS: Math.PI / 180 / 3600,
};

/** The frame's ID and, for a TK frame, its RELATIVE frame's name and the rotation from that frame to it. */
function tkStep(pool: Pool, name: string): { id: number; relative: string | null; m: Float64Array } {
  const id = numbers(pool, `FRAME_${name}`)[0]!;
  const cls = numbers(pool, `FRAME_${id}_CLASS`)[0];
  if (cls !== 4) return { id, relative: null, m: Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1) };
  const key = (k: string) => (pool.has(`TKFRAME_${id}_${k}`) ? `TKFRAME_${id}_${k}` : `TKFRAME_${name}_${k}`);
  const relative = string(pool, key("RELATIVE"));
  if (!relative) throw new Error(`TK frame ${name}: no RELATIVE`);
  const spec = string(pool, key("SPEC"));
  let m: Float64Array;
  if (spec === "MATRIX") {
    // stored column by column, the rotation from this frame to the RELATIVE one: its transpose read row by row
    m = Float64Array.from(numbers(pool, key("MATRIX")));
  } else if (spec === "ANGLES") {
    const angles = numbers(pool, key("ANGLES"));
    const axes = numbers(pool, key("AXES"));
    const unit = UNITS[string(pool, key("UNITS")) ?? ""];
    if (unit === undefined || angles.length !== 3 || axes.length !== 3) throw new Error(`TK frame ${name}: angles`);
    // [angle1]axis1 [angle2]axis2 [angle3]axis3 takes vectors from this frame to the RELATIVE one
    let r: Float64Array = Float64Array.from(rotate(angles[0]! * unit, axes[0]!));
    r = mxm(r, rotate(angles[1]! * unit, axes[1]!));
    r = mxm(r, rotate(angles[2]! * unit, axes[2]!));
    m = transpose(r);
  } else throw new Error(`TK frame ${name}: SPEC ${spec}`);
  return { id, relative, m };
}

/** The chain from a frame up through its TK RELATIVE frames: names, and the rotation from each to the first. */
function chain(pool: Pool, name: string): { names: string[]; toFrame: Float64Array[] } {
  const names = [name];
  const toFrame: Float64Array[] = [Float64Array.of(1, 0, 0, 0, 1, 0, 0, 0, 1)];
  for (let at = name; ;) {
    const step = tkStep(pool, at);
    if (!step.relative) return { names, toFrame };
    if (names.includes(step.relative)) throw new Error(`TK frame ${name}: a loop`);
    // rotation from the relative frame to `name` = (relative -> at) then (at -> name)
    toFrame.push(mxm(toFrame.at(-1)!, step.m));
    names.push(step.relative);
    at = step.relative;
  }
}

/** PXFORM between two frames joined by TK frames: the rotation taking `from` vectors to `to` vectors. */
export function tkRotation(pool: Pool, from: string, to: string): Float64Array {
  const a = chain(pool, from);
  const b = chain(pool, to);
  const i = a.names.findIndex((n) => b.names.includes(n));
  if (i < 0) throw new Error(`${from} and ${to} share no frame`);
  const j = b.names.indexOf(a.names[i]!);
  // to <- common <- from
  return mxm(b.toFrame[j]!, transpose(a.toFrame[i]!));
}

export interface Fov {
  shape: string;
  frame: string;
  boresight: number[];
  corners: number[][];
}

/** GETFOV for a corner-specified field of view (the shapes a rectangle or polygon gives). */
export function readFov(pool: Pool, code: number): Fov {
  const k = `INS${code}_`;
  const shape = string(pool, `${k}FOV_SHAPE`);
  const frame = string(pool, `${k}FOV_FRAME`);
  if (!shape || !frame) throw new Error(`instrument kernel: no INS${code} field of view`);
  if (shape !== "RECTANGLE" && shape !== "POLYGON") throw new Error(`INS${code}: shape ${shape} is not read here`);
  const boresight = numbers(pool, `${k}BORESIGHT`);
  const c = numbers(pool, `${k}FOV_BOUNDARY_CORNERS`);
  const corners: number[][] = [];
  for (let i = 0; i + 2 < c.length; i += 3) corners.push([c[i]!, c[i + 1]!, c[i + 2]!]);
  return { shape, frame, boresight, corners };
}
