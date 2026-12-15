// T-249 (VN-SCN-016): the ground view's picture of the sky: a stereographic projection of altitude and azimuth
// centred on where the user looks (wide fields stay recognisable, circles stay circles), the alt-az grid and the
// cardinal points. Pure.

const DEG = Math.PI / 180;

export interface Look {
  /** Where the view is centred: azimuth from north through east and altitude, degrees. */
  az: number;
  alt: number;
  /** Horizontal field of view, degrees (10..180). */
  fov: number;
}

export const LOOK_LIMITS = { minFov: 10, maxFov: 180, minAlt: -30, maxAlt: 90 } as const;

/** Clamped and wrapped. */
export function clampLook(l: Look): Look {
  return {
    az: ((l.az % 360) + 360) % 360,
    alt: Math.max(LOOK_LIMITS.minAlt, Math.min(LOOK_LIMITS.maxAlt, l.alt)),
    fov: Math.max(LOOK_LIMITS.minFov, Math.min(LOOK_LIMITS.maxFov, l.fov)),
  };
}

export interface Projector {
  /** Screen x, y (px, y down) of alt, az (degrees) into out; false behind the viewer (more than ~150 deg off). */
  project(alt: number, az: number, out: Float64Array | number[]): boolean;
  /** Pixels per degree at the centre. */
  pxPerDeg: number;
}

/** A projector for a look and a canvas of w x h px. */
export function projector(look: Look, w: number, h: number): Projector {
  const a0 = look.az * DEG;
  const h0 = look.alt * DEG;
  // forward, right and up in east, north, up coordinates
  const f = [Math.cos(h0) * Math.sin(a0), Math.cos(h0) * Math.cos(a0), Math.sin(h0)];
  const r = [Math.cos(a0), -Math.sin(a0), 0];
  const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
  const s = w / 2 / (2 * Math.tan((look.fov * DEG) / 4));
  return {
    pxPerDeg: s * DEG,
    project(alt, az, out) {
      const ca = Math.cos(alt * DEG);
      const v0 = ca * Math.sin(az * DEG);
      const v1 = ca * Math.cos(az * DEG);
      const v2 = Math.sin(alt * DEG);
      const z = v0 * f[0]! + v1 * f[1]! + v2 * f[2]!;
      if (z < -0.85) return false;
      const k = 2 / (1 + z);
      out[0] = w / 2 + s * k * (v0 * r[0]! + v1 * r[1]! + v2 * r[2]!);
      out[1] = h / 2 - s * k * (v0 * u[0]! + v1 * u[1]! + v2 * u[2]!);
      return true;
    },
  };
}

/** The alt-az grid as polylines of [alt, az] points: altitude circles every `altStep`, azimuth lines every `azStep`. */
export function altAzGrid(altStep = 15, azStep = 30): { alt: number; lines: [number, number][][] } {
  const lines: [number, number][][] = [];
  for (let a = altStep; a < 90; a += altStep) {
    const ring: [number, number][] = [];
    for (let z = 0; z <= 360; z += 2) ring.push([a, z]);
    lines.push(ring);
  }
  for (let z = 0; z < 360; z += azStep) {
    const m: [number, number][] = [];
    for (let a = 0; a <= 90 - altStep / 3; a += 2) m.push([a, z]);
    lines.push(m);
  }
  return { alt: altStep, lines };
}

/** The horizon as a polyline of [alt, az]. */
export const HORIZON: [number, number][] = Array.from({ length: 181 }, (_, i) => [0, 2 * i] as [number, number]);

export const CARDINALS: readonly { label: string; az: number }[] = [
  { label: "N", az: 0 },
  { label: "NE", az: 45 },
  { label: "E", az: 90 },
  { label: "SE", az: 135 },
  { label: "S", az: 180 },
  { label: "SW", az: 225 },
  { label: "W", az: 270 },
  { label: "NW", az: 315 },
];

/** "S", "SSW"...: the 16-point compass name of an azimuth. */
export function compass(az: number): string {
  const n = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return n[Math.round((((az % 360) + 360) % 360) / 22.5) % 16]!;
}
