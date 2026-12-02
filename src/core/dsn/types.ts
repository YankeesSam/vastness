// T-110 (VN-EXT-012): public/dsn/dsn.json, a build-time snapshot of NASA's DSN Now (tools/dsn). The app never asks
// DSN Now itself (ADR-0005): the snapshot is one instant, and the app says which.

export interface DsnComplex {
  /** DSN Now's site name: "gdscc", "mdscc", "cdscc". */
  id: string;
  name: string;
  /** Geodetic latitude and longitude, degrees (east positive), from DSN Now's config. */
  lat: number;
  lon: number;
}

export interface DsnSignal {
  /** Data rate, bits per second (0 on an uplink carrying no data at that moment). */
  bps: number;
  band: string;
}

export interface DsnLink {
  /** Horizons (NAIF) ID: DSN Now's target id, negated. */
  craft: number;
  /** DSN Now's short code ("VGR1") and the friendly name from its config. */
  code: string;
  name: string;
  /** One-way range and round-trip light-time as DSN Now gives them (3 significant figures); absent when not given. */
  rangeKm?: number;
  rtltS?: number;
  /** Active up and down links only. */
  up?: DsnSignal;
  down?: DsnSignal;
}

export interface DsnDish {
  /** "DSS63" and "DSS 63". */
  id: string;
  name: string;
  complex: string;
  /** "70M", "34M", "34MHEF". */
  type: string;
  azimuth: number;
  elevation: number;
  activity: string;
  /** Spacecraft the dish is pointed at; empty for maintenance and the like. */
  links: DsnLink[];
}

export interface DsnFile {
  credit: string;
  source: string;
  /** UTC date the snapshot was fetched. */
  retrieved: string;
  /** The snapshot instant, UTC ISO to the second. */
  time: string;
  complexes: DsnComplex[];
  dishes: DsnDish[];
}
