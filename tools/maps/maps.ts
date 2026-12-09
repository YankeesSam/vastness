// T-164 (VN-EXT-023): global albedo maps of Pluto, Charon and Ceres from the USGS Astrogeology mosaics (New Horizons
// LORRI and MVIC; Dawn FC), which are single 8-bit bands. T-167: Triton from USGS's Voyager 2 colour mosaic (three
// planar bands, taken as luminance) and the five Uranian moons from the USGS Voyager maps JPL's Solar System Simulator
// serves (1440 x 720, LZW). Pure: the source list, the tint that gives a grey mosaic the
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
  /**
   * `mosaic`: a large uncompressed TIFF, one 8-bit band (or three planar ones, taken as luminance), read by offset;
   * `small`: a whole LZW TIFF of one band (tools/maps/lzw.ts).
   */
  format: "mosaic" | "small";
  /** Output size; WIDTH x HEIGHT unless the source is smaller. */
  size?: [width: number, height: number];
  /**
   * T-167: scale the grey so the imaged mean is the catalogue colour's brightest channel, so the map is on average the
   * colour the body was drawn with (the Voyager maps are each stretched to their own range: Umbriel's would be as
   * bright as Ariel's).
   */
  level?: true;
  credit: string;
  /**
   * Known places, latitude and east longitude (degrees), and how their tone compares with the map's imaged mean: a
   * bright one at least `ratio` times it, a dark one at most `ratio` times it; `radius` in cells (default: peakNear's
   * and meanNear's).
   */
  anchors: [what: string, lat: number, lon: number, kind: "bright" | "dark", ratio: number, radius?: number][];
}

export const SOURCES: MapSource[] = [
  {
    id: 999,
    name: "pluto",
    url: `${USGS}/Pluto_NewHorizons_Global_Mosaic_300m_Jul2017_8bit.tif`,
    west: 0,
    format: "mosaic",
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
    format: "mosaic",
    credit:
      "Charon map: NASA/JHUAPL/SwRI New Horizons LORRI and MVIC global mosaic (300 m, July 2017), USGS Astrogeology Science Center",
    anchors: [["Mordor Macula", 85, 0, "dark", 0.8]],
  },
  {
    id: 20000001,
    name: "ceres",
    url: `${USGS}/Ceres_Dawn_FC_DLR_global_20ppd_Oct2015.tif`,
    west: 0,
    format: "mosaic",
    credit:
      "Ceres map: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA Dawn Framing Camera global mosaic (20 px/degree, DLR, October 2015), USGS Astrogeology Science Center",
    anchors: [["Occator's Cerealia Facula", 19.8, 239.3, "bright", 1.5]],
  },
  // T-188: DLR's HAMO mosaic (Roatsch et al. 2012), 26704 x 13352, column 0 at -180 (its GeoTIFF tie point). The
  // GeoTIFF does not name the meridian; Olbers Regio does: (11 N, 0 E) in Claudia Double-Prime, the system of the
  // PDS Dawn archive, of the NAIF kernel Vesta's rotation comes from and of its shape (T-168, T-187), and (11 N,
  // 210 E) in the Dawn team's Claudia system (Li 2012, VESTA_COORDINATES in the PDS Dawn bundles). Measured
  // 2026-12-09: the darkest 14-degree patch between 15 S and 25 N is at 0 E (21 N); about Olbers 1.04 of the mean,
  // 1.35 at 210 E and 1.40 at 180 E. The mean is low against the bright equator (the north was in shadow during
  // HAMO), so "dark" here is under 1.1 of it.
  {
    id: 20000004,
    name: "vesta",
    url: `${USGS}/Vesta_Dawn_FC_HAMO_Mosaic_Global_74ppd.tif`,
    west: -180,
    format: "mosaic",
    credit:
      "Vesta map: NASA/JPL-Caltech/UCLA/MPS/DLR/IDA Dawn Framing Camera HAMO global mosaic (74 px/degree, DLR), USGS Astrogeology Science Center",
    anchors: [["Olbers Regio (Claudia Double-Prime)", 11, 0, "dark", 1.1, 40]],
  },
  // T-167: landmarks from the IAU Gazetteer of Planetary Nomenclature (planetocentric, east, 0..360); each was checked
  // against its mirror image (the same latitude at the opposite longitude), which fails or is unimaged
  {
    id: 801,
    name: "triton",
    url: `${USGS}/Triton_Voyager2_ClrMosaic_GlobalFill_600m.tif`,
    west: -180,
    format: "mosaic",
    level: true,
    credit:
      "Triton map: NASA/JPL Voyager 2 global colour mosaic (600 m, gaps filled from lower-resolution images), USGS Astrogeology Science Center",
    // Zin Maculae, a dark core about a degree across in a bright halo (so a small radius): 0.87 of the mean at the
    // gazetteer point, its mirror 1.08
    anchors: [["Zin Maculae", -24.5, 68, "dark", 0.93, 2]],
  },
  ...(
    [
      [701, "ariel", 1, [["Ataksak, a bright rayed crater", -53.1, 224.3, "bright", 1.2]]],
      [702, "umbriel", 2, [["Wunda's bright floor", -7.9, 273.6, "bright", 1.15]]],
      [703, "titania", 3, [["Ursula", -12.4, 45.2, "bright", 1.3]]],
      [704, "oberon", 4, [["Othello's dark floor", -66, 42.9, "dark", 0.85, 6]]],
      [705, "miranda", 5, [["Elsinore Corona", -24.8, 257.1, "bright", 1.4]]],
    ] as const
  ).map(([id, name, n, anchors]): MapSource => ({
    id,
    name,
    url: `https://space.jpl.nasa.gov/tmaps/pix/ura${n}vuu2.tif`,
    west: -180,
    format: "small",
    size: [1440, 720],
    level: true,
    credit: `${name[0]!.toUpperCase()}${name.slice(1)} map: NASA/JPL Voyager 2 images mosaicked by the USGS Astrogeology Science Center (T. Becker), from JPL's Solar System Simulator`,
    anchors: anchors.map((a) => [...a]),
  })),
];

/** T-167: multiplies a grey grid so its imaged `mean` becomes the brightest channel of `colour`. */
export function level(g: Grid, mean: number, colour: string): void {
  const top = Math.max(...[1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)));
  const k = top / mean;
  for (let i = 0; i < g.data.length; i++) g.data[i] = g.data[i]! * k;
}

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
  return src.anchors.flatMap(([what, lat, lon, kind, ratio, radius]) => {
    const v = kind === "bright" ? peakNear(g, lat, lon, radius) : meanNear(g, lat, lon, radius);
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
