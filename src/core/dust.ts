// T-289 (VN-SCN-032): dust between the planets. The zodiacal cloud and Earth's ring are the model fitted to the COBE
// satellite's DIRBE sky maps (Kelsall et al. 1998, ApJ 508, 44): a flattened cloud thinning outward, a ring of dust
// held in resonance with Earth just outside its orbit, and a denser clump in that ring trailing Earth by 10 degrees.
// Formulas and values are those of the DIRBE team's own code as carried by ZodiPy (San et al. 2022, A&A 666, A107,
// sec. 2; its component_params.py), which differs from the paper's text by factors of 2 in the ring's exponents.
// Venus' ring was found by the Helios probes (Leinert and Moster 2007), imaged by STEREO (Jones et al. 2013) and by
// Parker Solar Probe (Stenborg et al. 2021): about 10% denser than the cloud there, 0.06 AU wide and 0.048 AU thick
// on Venus' orbit, even all the way around as far as is known (the summary of Courtot and Millinger 2025, A&A,
// arXiv:2504.16610, sec. 2). The three faint dust bands of the DIRBE model are left out.
// Lengths AU, ecliptic J2000 from the Sun; densities are cross-section per volume, 1/AU. Pure.

const DEG = Math.PI / 180;

/** The unit normal of a plane with inclination and ascending node in degrees. */
export function planeNormal(incDeg: number, nodeDeg: number): [number, number, number] {
  const i = incDeg * DEG;
  const o = nodeDeg * DEG;
  return [Math.sin(o) * Math.sin(i), -Math.cos(o) * Math.sin(i), Math.cos(i)];
}

export const CLOUD = {
  centre: [0.0118878, 0.0054765, -0.0021531],
  normal: planeNormal(2.0335188, 77.657956),
  n0: 1.13443739e-7,
  alpha: 1.33706967,
  beta: 4.1415004,
  gamma: 0.942061794,
  mu: 0.188731765,
  /** The model's outer edge: Jupiter's orbit. */
  outerAu: 5.2,
} as const;

export const EARTH_RING = {
  normal: planeNormal(0.48707166, 22.27898),
  n0: 1.82605278e-8,
  r: 1.02819243,
  sigmaR: 0.025,
  sigmaZ: 0.054068037,
} as const;

/** The clump trailing Earth. */
export const EARTH_TRAIL = {
  n0: 2.00942672e-8,
  r: 1.05791827,
  sigmaR: 0.102873147,
  sigmaZ: 0.091442964,
  /** Ecliptic longitude from Earth's, degrees: behind it in its orbit. */
  thetaDeg: -10,
  sigmaThetaDeg: 12.1152109,
} as const;

export const VENUS_RING = {
  normal: planeNormal(3.39471, 76.68),
  r: 0.723,
  widthAu: 0.06,
  thicknessAu: 0.048,
  /** Over the cloud's own density there. */
  excess: 0.1,
} as const;

const dot = (a: readonly number[], p: ArrayLike<number>): number => a[0]! * p[0]! + a[1]! * p[1]! + a[2]! * p[2]!;

/** The cloud's fall-off away from its middle plane; zeta = height / distance. */
export function cloudFan(zeta: number): number {
  const g = zeta < CLOUD.mu ? (zeta * zeta) / (2 * CLOUD.mu) : zeta - CLOUD.mu / 2;
  return Math.exp(-CLOUD.beta * g ** CLOUD.gamma);
}

/** The zodiacal cloud's density at a point. */
export function cloudDensity(p: ArrayLike<number>): number {
  const q = [p[0]! - CLOUD.centre[0], p[1]! - CLOUD.centre[1], p[2]! - CLOUD.centre[2]];
  const r = Math.hypot(q[0]!, q[1]!, q[2]!);
  return CLOUD.n0 * r ** -CLOUD.alpha * cloudFan(Math.abs(dot(CLOUD.normal, q)) / r);
}

/** Earth's ring and its trailing clump at a point, for Earth at ecliptic longitude `earthLon` (rad). */
export function earthRingDensity(p: ArrayLike<number>, earthLon: number): number {
  const r = Math.hypot(p[0]!, p[1]!, p[2]!);
  const z = Math.abs(dot(EARTH_RING.normal, p));
  const ring = EARTH_RING.n0 * Math.exp(-(((r - EARTH_RING.r) / EARTH_RING.sigmaR) ** 2) - z / EARTH_RING.sigmaZ);
  const from = Math.atan2(p[1]!, p[0]!) - earthLon - EARTH_TRAIL.thetaDeg * DEG;
  const theta = Math.atan2(Math.sin(from), Math.cos(from)) / DEG;
  return (
    ring +
    EARTH_TRAIL.n0 *
      Math.exp(
        -(((r - EARTH_TRAIL.r) / EARTH_TRAIL.sigmaR) ** 2) -
          z / EARTH_TRAIL.sigmaZ -
          (theta / EARTH_TRAIL.sigmaThetaDeg) ** 2,
      )
  );
}

/** Venus' ring at a point: even within its width and thickness, nothing outside. */
export function venusRingDensity(p: ArrayLike<number>): number {
  const r = Math.hypot(p[0]!, p[1]!, p[2]!);
  const z = Math.abs(dot(VENUS_RING.normal, p));
  if (Math.abs(r - VENUS_RING.r) > VENUS_RING.widthAu / 2 || z > VENUS_RING.thicknessAu / 2) return 0;
  return VENUS_RING.excess * cloudDensity(p);
}

export const CLOUD_LABEL = "Zodiacal dust cloud (COBE model)";
export const EARTH_RING_LABEL = `Earth's dust ring · densest at ${EARTH_RING.r.toFixed(2)} AU`;
export const EARTH_TRAIL_LABEL = "Dust trailing Earth";
export const VENUS_RING_LABEL = `Venus' dust ring · ${100 * VENUS_RING.excess}% denser than around it`;
