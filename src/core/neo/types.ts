// T-121 (VN-EXT-019): the shape of public/neo/hazard.json, written by tools/neo (hazard.ts) and read by the app. JPL
// SSD/CNEOS at build time: Sentry's impact-risk list, Scout's unconfirmed new near-Earth objects (with one of
// Scout's sampled orbits where Scout gives one) and the CNEOS fireball reports.

/** One Sentry object (sentry.api summary). */
export interface SentryObject {
  des: string;
  fullname: string;
  /** Absolute magnitude. */
  h: number | null;
  /** Estimated diameter, km. */
  diameter_km: number | null;
  /** Cumulative impact probability over all listed potential impacts. */
  ip: number;
  /** Cumulative and maximum Palermo scale. */
  ps_cum: number | null;
  ps_max: number | null;
  /** Maximum Torino scale (0..10); null where Sentry gives none. */
  ts_max: number | null;
  /** Number of potential impacts listed. */
  n_imp: number;
  /** Years of the potential impacts, "2064-2064". */
  range: string;
  /** Date of the last observation used, UTC. */
  last_obs: string;
  /** Speed relative to Earth without its gravity, km/s. */
  v_inf_km_s: number | null;
}

/** One of Scout's sampled orbits: heliocentric ecliptic J2000 elements (Scout API orbits=1). */
export interface ScoutOrbit {
  epoch_jd_tdb: number;
  e: number;
  q_au: number;
  tp_jd_tdb: number;
  i_deg: number;
  node_deg: number;
  peri_deg: number;
}

/** One Scout object (scout.api summary). */
export interface ScoutObject {
  name: string;
  /** Scout's scores, 0..100: chance it is a NEO, a PHA, geocentric, an Earth impactor (ieo). */
  neo_score: number;
  pha_score: number;
  geocentric_score: number;
  ieo_score: number;
  /** Scout's impact rating, 0 (negligible) to 4. */
  rating: number | null;
  /** Nominal close approach distance, lunar distances. */
  ca_dist_ld: number | null;
  v_inf_km_s: number | null;
  moid_au: number | null;
  h: number | null;
  vmag: number | null;
  n_obs: number;
  /** Observation arc, hours. */
  arc_h: number | null;
  /** Plane-of-sky uncertainty now and a day later, arcmin. */
  unc_arcmin: number | null;
  unc_p1_arcmin: number | null;
  /** Scout's last run on the object, UTC "2026-12-03 21:48". */
  last_run: string;
  /** One sampled orbit, or null where Scout gives none. */
  orbit: ScoutOrbit | null;
}

/** One CNEOS fireball report with a location (fireball.api). */
export interface Fireball {
  /** Peak brightness, UTC ISO "1988-04-15T03:03:10Z". */
  date: string;
  /** Total radiated energy, joules. */
  energy_j: number;
  /** Estimated impact energy, kilotons of TNT. */
  impact_kt: number;
  /** Geodetic latitude, degrees north; longitude, degrees east. */
  lat: number;
  lon: number;
  /** Altitude at peak brightness, km; speed, km/s; where reported. */
  alt_km: number | null;
  vel_km_s: number | null;
}

export interface HazardFile {
  source: string;
  credit: string;
  retrieved: string;
  sentry: { total: number; kept: number; objects: SentryObject[] };
  scout: { objects: ScoutObject[] };
  fireballs: { total: number; unlocated: number; events: Fireball[] };
}
