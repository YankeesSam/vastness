// T-109 (VN-EXT-013): public/insitu/<file>.json, in-situ measurements from HAPI services (NASA CDAWeb; from T-117
// also NASA PDS PPI and CDPP AMDA), binned at build time (tools/hapi; the choices are in data/insitu.json). The app
// never asks those servers itself (ADR-0005).

export interface InsituSeries {
  /** The HAPI parameter name. */
  key: string;
  label: string;
  units: string;
  /** Plotted on a log scale. */
  log: boolean;
  /** Mean of the bin's measurements, 3 significant figures; null where there were none. */
  values: Array<number | null>;
}

export interface InsituEvent {
  /** UTC date. */
  date: string;
  text: string;
}

export interface InsituFile {
  craft: number;
  /** The HAPI dataset, or several joined by ", " when more than one feeds the series. */
  dataset: string;
  credit: string;
  source: string;
  retrieved: string;
  /** First bin's start, UTC ISO; bins follow every stepS seconds of UTC. */
  start: string;
  stepS: number;
  /** Days either side of the time shown that the plot spans. */
  windowDays: number;
  series: InsituSeries[];
  events: InsituEvent[];
}
