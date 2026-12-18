// T-251 (VN-UI-007): the phone sky guide's geometry. A phone's DeviceOrientation angles (W3C: alpha about the
// vertical, counter-clockwise from north; beta about the device's x; gamma about its y; Z-X'-Y'' intrinsic) turned
// into where its back camera looks, in true azimuth and altitude; the calibration offset from a known object; and the
// arrow that points to an object off the screen. Pure.

import type { Look } from "./skyview";

const DEG = Math.PI / 180;

export interface Orientation {
  /** Degrees, as DeviceOrientationEvent gives them, alpha relative to magnetic north. */
  alpha: number;
  beta: number;
  gamma: number;
}

/** An angle wrapped to (-180, 180]. */
export const wrap180 = (a: number): number => {
  const w = (((a % 360) + 360) % 360) - 360;
  return w <= -180 ? w + 360 : w;
};
const wrap360 = (a: number): number => ((a % 360) + 360) % 360;

/**
 * Where the back camera (the device's -z) looks: altitude and true azimuth, degrees. `correction` is added to the
 * magnetic azimuth: the declination plus any calibration offset.
 */
export function deviceLook(o: Orientation, correction: number): { az: number; alt: number } {
  const ca = Math.cos(o.alpha * DEG);
  const sa = Math.sin(o.alpha * DEG);
  const cb = Math.cos(o.beta * DEG);
  const sb = Math.sin(o.beta * DEG);
  const cg = Math.cos(o.gamma * DEG);
  const sg = Math.sin(o.gamma * DEG);
  // -(R e_z) with R = Rz(alpha) Rx(beta) Ry(gamma), in east, north, up
  const e = -ca * sg - sa * sb * cg;
  const n = -sa * sg + ca * sb * cg;
  const u = -cb * cg;
  const alt = Math.asin(Math.max(-1, Math.min(1, u))) / DEG;
  const az = Math.hypot(e, n) < 1e-9 ? 0 : Math.atan2(e, n) / DEG;
  return { az: wrap360(az + correction), alt };
}

/** The offset to add to readings so that `measuredAz` (degrees) reads `targetAz`: the shortest turn. */
export const calibrationOffset = (measuredAz: number, targetAz: number): number => wrap180(targetAz - measuredAz);

export interface Arrow {
  /** Where to draw it, px from the top left, inside the margin. */
  x: number;
  y: number;
  /** Its direction on screen, radians from +x towards +y (screen y is down). */
  angle: number;
  /** How far the object is from the centre of the view, degrees. */
  turnDeg: number;
}

/** An arrow at the screen's edge towards an object off the screen, or null when it is on the screen. */
export function arrowTo(
  look: Look,
  target: { alt: number; az: number },
  w: number,
  h: number,
  margin = 28,
): Arrow | null {
  const a0 = look.az * DEG;
  const h0 = look.alt * DEG;
  const f = [Math.cos(h0) * Math.sin(a0), Math.cos(h0) * Math.cos(a0), Math.sin(h0)];
  const r = [Math.cos(a0), -Math.sin(a0), 0];
  const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
  const ca = Math.cos(target.alt * DEG);
  const v = [ca * Math.sin(target.az * DEG), ca * Math.cos(target.az * DEG), Math.sin(target.alt * DEG)];
  const dot = (p: number[]) => v[0]! * p[0]! + v[1]! * p[1]! + v[2]! * p[2]!;
  const z = dot(f);
  const dx = dot(r);
  const dy = dot(u);
  // the same stereographic projection as skyview.projector
  if (z > -0.85) {
    const s = w / 2 / (2 * Math.tan((look.fov * DEG) / 4));
    const k = 2 / (1 + z);
    const x = w / 2 + s * k * dx;
    const y = h / 2 - s * k * dy;
    if (x >= 0 && x <= w && y >= 0 && y <= h) return null;
  }
  const angle = Math.atan2(-dy, dx);
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const hw = Math.max(0, w / 2 - margin);
  const hh = Math.max(0, h / 2 - margin);
  const t = Math.min(
    Math.abs(c) > 1e-9 ? hw / Math.abs(c) : Infinity,
    Math.abs(sn) > 1e-9 ? hh / Math.abs(sn) : Infinity,
  );
  return {
    x: w / 2 + t * c,
    y: h / 2 + t * sn,
    angle,
    turnDeg: Math.acos(Math.max(-1, Math.min(1, z))) / DEG,
  };
}
