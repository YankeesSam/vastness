// T-164 (VN-EXT-023): global albedo maps of Pluto, Charon and Ceres from the USGS Astrogeology mosaics (New Horizons
// LORRI and MVIC; Dawn FC), which are single 8-bit bands. Pure: the source list, the tint that gives a grey mosaic the
// body's catalogue colour, the plain fill of unimaged cells, and the landmark checks run before anything is written.
// The download, the row-by-row reduction (tools/topo/grid.ts) and the JPEG encoding are tools/maps/build.ts.

import type { Grid } from "../topo/grid.ts";

export const WIDTH = 2048;
export const HEIGHT = 1024;

const USGS = "https://planetarymaps.usgs.gov/mosaic";

export interface MapSource {
  /** Horizons ID. */
  id: number;
  name: string;
  url: string;
  /** Longitude of column 0 in the source: 0 (0..360 east) or -180. */
  west: 0 | -180;
  credit: string;
  /**
   * Known places, latitude and east longitude (degrees), and how their tone compares with the map's imaged mean: a
   * bright one at least `ratio` times it, a dark one at most `ratio` times it.
   */
  anchors: [what: string, lat: number, lon: number, kind: "bright" | "dark", ratio: number][];
}

export const SOURCES: MapSource[] = [
  {
    id: 999,
    name: "pluto",
    url: `${USGS}/Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif`,
    west: 0,
    credit:
      "Pluto map: NASA/JHUAPL/SwRI New Horizons LORRI and MVIC global mosaic (300 m, July 2017), USGS Astrogeology Science Center",
    anchors: [
      ["Sputnik Planitia", 20, 178, "bright", 1.2],
      ["Cthulhu Macula", -5, 105, "dark", 0.7],
    ],
  },
  {
    id: 901,
    name: "charon",
    url: `${USGS}/Charon_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif`,
    west: -180,
    credit:
      "Charon map: NASA/JHUAPL/SwRI New Horizons LORRI and MVIC global mosaic (300 m, July 2017), USGS Astrogeology Science Center",
    anchors: [["Mordor Macula", 85, 0, "dark", 0.8]],
  },
  {
    id: 20000001,
    name: "ceres",
    url: `${USGS}/Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif`,
    west: 0,
    credit:
      "Ceres map: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA Dawn Framing Camera global mosaic (20 px/degree, DLR, October 2015), USGS Astrogeology Science Center",
    anchors: [["Occator's Cerealia Facula", 19.8, 239.3, "bright", 1.5]],
  },
];

/** The mean of a grid's known (not NaN) cells and the share of cells that are known. */
export function imaged(g: Grid): { mean: number; share: number } {
  let s = 0;
  let n = 0;
  for (const v of g.data)
    if (!Number.isNaN(v)) {
      s += v;
      n++;
    }
  if (n === 0) throw new Error("map has no imaged cells");
  return { mean: s / n, share: n / g.data.length };
}

/** Unimaged (NaN) cells set to `value`: one plain tone, so a gap does not read as a shadow on the sphere. */
export function fillPlain(g: Grid, value: number): void {
  for (let k = 0; k < g.data.length; k++) if (Number.isNaN(g.data[k]!)) g.data[k] = value;
}

/** Brightest cell within `radius` cells of a latitude and east longitude (the grid starts at -180). */
export function peakNear(g: Grid, lat: number, lon: number, radius = 2): number {
  const ci = Math.floor((((lon + 540) % 360) / 360) * g.width);
  const cj = Math.floor(((90 - lat) / 180) * g.height);
  let best = -Infinity;
  for (let b = -radius; b <= radius; b++)
    for (let a = -radius; a <= radius; a++) {
      const j = Math.min(g.height - 1, Math.max(0, cj + b));
      best = Math.max(best, g.data[j * g.width + ((ci + a + g.width) % g.width)]!);
    }
  return best;
}

/** Mean of the cells within `radius` cells of a latitude and east longitude. */
export function meanNear(g: Grid, lat: number, lon: number, radius = 8): number {
  const ci = Math.floor((((lon + 540) % 360) / 360) * g.width);
  const cj = Math.floor(((90 - lat) / 180) * g.height);
  let s = 0;
  let n = 0;
  for (let b = -radius; b <= radius; b++)
    for (let a = -radius; a <= radius; a++) {
      const j = Math.min(g.height - 1, Math.max(0, cj + b));
      s += g.data[j * g.width + ((ci + a + g.width) % g.width)]!;
      n++;
    }
  return s / n;
}

/** Problems with a map's landmarks against its imaged mean; empty when every one holds. */
export function checkAnchors(src: MapSource, g: Grid, mean: number): string[] {
  return src.anchors.flatMap(([what, lat, lon, kind, ratio]) => {
    const v = kind === "bright" ? peakNear(g, lat, lon) : meanNear(g, lat, lon);
    const ok = kind === "bright" ? v >= ratio * mean : v <= ratio * mean;
    return ok
      ? []
      : [
          `${src.name}: ${what} (${lat}, ${lon} E) is ${v.toFixed(0)}, expected ${kind} against mean ${mean.toFixed(0)}`,
        ];
  });
}

/** A grey grid (0..255) as RGB, multiplied by `colour` scaled so its brightest channel is 1. */
export function tint(g: Grid, colour: string): Uint8Array {
  const c = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const top = Math.max(...c);
  const k = c.map((x) => x / top);
  const out = new Uint8Array(3 * g.data.length);
  for (let i = 0; i < g.data.length; i++) {
    const v = Math.min(255, Math.max(0, g.data[i]!));
    for (let ch = 0; ch < 3; ch++) out[3 * i + ch] = Math.round(v * k[ch]!);
  }
  return out;
}
