// T-286 (VN-SCN-030): what the Sun is moving through. The Local Interstellar Cloud, a few light-years of thin warm gas:
// its edge as fitted to the hydrogen seen towards 62 stars, r(direction) from its centre in spherical harmonics to
// degree 2 (Linsky, Redfield and Tilipman 2019, ApJ 886, 41, Table 3, arXiv:1910.01243; the 2019 refit of Redfield
// and Linsky's model with twice the measured gas density). Its table gives real harmonics on galactic axes (checked
// against the paper's own distances to the edge). The Sun is at its edge: on the numbers as printed, a few hundredths
// of a parsec from it. Around both, the Local Bubble, blown by supernovae in the last 14 million years: the paper's
// best-fit sphere (Zucker et al. 2022, Nature 601, 334, Methods: centre (39, 7, -18) pc, radius 165 pc now). The real
// shell is irregular, so the young star clusters on it, drawn where they were measured (its Extended Data Table 1),
// lie some way inside or outside the sphere. Parsecs from the Sun on galactic axes (x to the Galactic Centre, z to
// the north galactic pole). Pure.

import { eclipticFromEquatorial } from "./frames";
import { equatorialFromGalactic } from "./sky/galactic";

export const LIC_CENTRE: readonly number[] = [-0.8, 0.7, -0.4];

/** Table 3: amplitudes, pc, of Y00; Y10, Y1-1, Y11; Y20, Y2-1, Y21, Y2-2, Y22. */
const LIC_A = [4.708, -0.519, 0.421, -0.524, 0.197, -0.36, 0.172, -0.193, 0.022] as const;

const K0 = Math.sqrt(1 / (4 * Math.PI));
const K1 = Math.sqrt(3 / (4 * Math.PI));
const K2 = Math.sqrt(15 / (4 * Math.PI));
const K20 = Math.sqrt(5 / (16 * Math.PI));

/** From the cloud's centre to its edge along a unit direction on galactic axes, pc. */
export function licRadius(u: ArrayLike<number>): number {
  const [x, y, z] = [u[0]!, u[1]!, u[2]!];
  const a = LIC_A;
  return (
    a[0] * K0 +
    K1 * (a[1] * z + a[2] * y + a[3] * x) +
    K20 * a[4] * (3 * z * z - 1) +
    K2 * (a[5] * y * z + a[6] * x * z + a[7] * x * y + (a[8] * (x * x - y * y)) / 2)
  );
}

/** From the Sun along a unit direction to the cloud's far edge, pc (0 when the line misses it). */
export function licEdge(u: ArrayLike<number>): number {
  const inside = (d: number): boolean => {
    const q = [0, 1, 2].map((i) => d * u[i]! - LIC_CENTRE[i]!);
    const r = Math.hypot(q[0]!, q[1]!, q[2]!);
    return r < licRadius(q.map((v) => v / r));
  };
  let hi = 6;
  while (hi > 0 && !inside(hi)) hi -= 0.02;
  return Math.max(0, hi);
}

export const BUBBLE = { centre: [39, 7, -18], radiusPc: 165, ageMyr: 14.4 } as const;

export interface YoungCluster {
  region: string;
  name: string;
  /** Galactic, pc from the Sun. */
  at: readonly [number, number, number];
  ageMyr: number;
}

const cluster = (region: string, name: string, x: number, y: number, z: number, ageMyr: number): YoungCluster => ({
  region,
  name,
  at: [x, y, z],
  ageMyr,
});

/**
 * Extended Data Table 1: the clusters of the star-forming regions on the bubble's surface, and the three parts of the
 * Scorpius-Centaurus association, whose two oldest held the stars that exploded.
 */
export const YOUNG_CLUSTERS: readonly YoungCluster[] = [
  cluster("Taurus", "L1495", -122, 24, -35, 1),
  cluster("Taurus", "B213", -151, 24, -43, 3),
  cluster("Taurus", "North", -128, 17, -38, 2),
  cluster("Taurus", "L1524", -123, 13, -34, 2),
  cluster("Taurus", "L1527", -136, 14, -33, 3),
  cluster("Taurus", "L1546", -155, 12, -45, 2),
  cluster("Taurus", "South", -116, 6, -37, 6),
  cluster("Taurus", "L1551", -136, 2, -49, 2),
  cluster("Taurus", "L1558", -123, 0, -45, 3),
  cluster("Taurus", "L1544", -170, -3, -21, 3),
  cluster("Taurus", "118 Tau East", -109, -7, -9, 6),
  cluster("Chamaeleon", "I North", 84, -165, -49, 2),
  cluster("Chamaeleon", "I South", 82, -161, -51, 2),
  cluster("Chamaeleon", "II", 105, -158, -48, 2),
  cluster("Lupus", "4", 145, -63, 23, 3),
  cluster("Lupus", "3", 146, -54, 25, 3),
  cluster("Lupus", "off the cloud", 146, -52, 29, 3),
  cluster("Ophiuchus", "Rho Ophiuchi I", 131, -15, 40, 1),
  cluster("Ophiuchus", "Rho Ophiuchi II", 131, -14, 43, 10),
  cluster("Corona Australis", "off the cloud", 141, -4, -34, 6),
  cluster("Corona Australis", "on the cloud", 143, 0, -43, 5),
  cluster("Upper Scorpius", "Upper Scorpius", 130, -19, 53, 10),
  cluster("Upper Centaurus-Lupus", "Upper Centaurus-Lupus", 109, -61, 29, 16),
  cluster("Lower Centaurus-Crux", "Lower Centaurus-Crux", 57, -93, 11, 15),
];

export interface Region {
  name: string;
  /** Mean place of its clusters, pc. */
  at: [number, number, number];
  /** The oldest stars counted, millions of years. */
  ageMyr: number;
  label: string;
}

const PC_LY = 3.261563777;

export const REGIONS: readonly Region[] = [...new Set(YOUNG_CLUSTERS.map((c) => c.region))].map((name) => {
  const of = YOUNG_CLUSTERS.filter((c) => c.region === name);
  const at = [0, 1, 2].map((i) => of.reduce((s, c) => s + c.at[i]!, 0) / of.length) as [number, number, number];
  const ly = Math.round((Math.hypot(...at) * PC_LY) / 10) * 10;
  const exploded = name.endsWith("Centaurus-Lupus") || name.endsWith("Centaurus-Crux");
  return {
    name,
    at,
    ageMyr: Math.max(...of.map((c) => c.ageMyr)),
    label: `${name} · ${ly} ly${exploded ? " · its supernovae blew the bubble" : ""}`,
  };
});

export const LIC_LABEL = "Local Interstellar Cloud · the Sun is at its edge";
export const BUBBLE_LABEL = `Local Bubble · about ${BUBBLE.radiusPc} pc (${Math.round((BUBBLE.radiusPc * PC_LY) / 10) * 10} ly) in radius`;

const eq = new Float64Array(3);

/** Galactic axes to ecliptic J2000. */
export function eclipticFromGalactic(v: ArrayLike<number>, out: Float64Array): Float64Array {
  equatorialFromGalactic(v, eq);
  return eclipticFromEquatorial(eq, out);
}

export interface ShellMesh {
  /** xyz pc from the Sun, galactic. */
  positions: Float64Array;
  index: Uint32Array;
}

/** A closed surface r(direction) about `centre`, `rings` from pole to pole and `segments` around. */
export function shell(
  centre: readonly number[],
  radius: (u: ArrayLike<number>) => number,
  rings: number,
  segments: number,
): ShellMesh {
  const positions = new Float64Array(3 * (rings + 1) * (segments + 1));
  const index = new Uint32Array(6 * rings * segments);
  let k = 0;
  let q = 0;
  for (let i = 0; i <= rings; i++) {
    const b = (Math.PI * i) / rings;
    for (let j = 0; j <= segments; j++) {
      const l = (2 * Math.PI * j) / segments;
      const u = [Math.sin(b) * Math.cos(l), Math.sin(b) * Math.sin(l), Math.cos(b)];
      const r = radius(u);
      if (i < rings && j < segments) {
        const a = k / 3;
        const c = a + segments + 1;
        index.set([a, c, a + 1, a + 1, c, c + 1], q);
        q += 6;
      }
      for (let x = 0; x < 3; x++) positions[k++] = centre[x]! + r * u[x]!;
    }
  }
  return { positions, index };
}
