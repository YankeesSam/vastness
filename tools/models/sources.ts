// T-096: the spacecraft models NASA publishes, what each is drawn for, its true size and its conventional attitude. No
// model with stated terms was found for JUICE (ESA's SPICE archive has one without a licence), Lucy, Psyche (third-party
// only) and CAPSTONE on 2026-12-01: those keep the generic model.

import type { Axis, Target } from "./build.ts";
import type { Part } from "./glb.ts";

export interface ModelSource {
  /** Output name, public/models/<file>.glb. */
  file: string;
  ids: number[];
  url: string;
  page: string;
  credit: string;
  /** Metres per source unit. */
  metres: number;
  /** The known dimension `metres` was checked against or set from. */
  size: string;
  /** Model axes: the first held on its target, the second as near its own as it goes. */
  primary: { axis: Axis; target: Target };
  secondary: { axis: Axis; target: Target };
  /** Materials of coplanar solar cells to draw as one sheet per side. */
  cells?: RegExp;
  /** T-142: what the model is when it stands in for another (a sister spacecraft's model). */
  note?: string;
  /** T-142: source parts to leave out (stray objects away from the spacecraft). */
  drop?: (p: Part) => boolean;
  /** Linear RGB in place of a source material's colour. */
  recolour?: Record<string, Axis>;
}

const CREDIT = "Spacecraft models from NASA 3D Resources (NASA and its contributors), reduced for this app";
const REPO = "https://github.com/nasa/NASA-3D-Resources";
const COMMIT = "11ebb4ee043715aefbba6aeec8a61746fad67fa7";
const DAM = "https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09";

/** A model of the NASA 3D Resources repository, at a fixed commit. */
const github = (path: string) => ({
  url: `https://raw.githubusercontent.com/nasa/NASA-3D-Resources/${COMMIT}/3D%20Models/${path.split("/").map(encodeURIComponent).join("/")}`,
  page: `${REPO}/tree/${COMMIT}/3D%20Models/${encodeURIComponent(path.split("/")[0]!)}`,
  credit: CREDIT,
});
/** A model on science.nasa.gov. */
const science = (path: string, slug: string) => ({
  url: `${DAM}/${path}`,
  page: `https://science.nasa.gov/resource/${slug}/`,
  credit: CREDIT,
});

const on = (axis: Axis, target: Target) => ({ axis, target });
const X: Axis = [1, 0, 0];
const Y: Axis = [0, 1, 0];
const Z: Axis = [0, 0, 1];
const minY = (p: Part): number => {
  let m = Infinity;
  for (let i = 1; i < p.position.length; i += 3) m = Math.min(m, p.position[i]!);
  return m;
};
const minus = (a: Axis): Axis => a.map((x) => 0 - x) as Axis;
const OSIRIS =
  "Origins, Spectral Interpretation, Resource Identification, and Security - Regolith Explorer (OSIRIS-REx)";

export const SOURCES: ModelSource[] = [
  {
    file: "voyager",
    ids: [-31, -32],
    ...github("Voyager Probe (B)/Voyager Probe (B).glb"),
    metres: 3.66 / 3.81,
    size: "high-gain antenna 3.66 m across",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
  {
    file: "new-horizons",
    ids: [-98],
    ...science("n/New_Horizons.glb", "new-horizons-3d-model"),
    metres: 2.1 / 1.88,
    size: "high-gain antenna 2.1 m across",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
  {
    file: "parker",
    ids: [-96],
    ...github("Parker Solar Probe/Parker Solar Probe.glb"),
    metres: 1,
    size: "heat shield 2.3 m across",
    primary: on(minus(Z), "sun"),
    secondary: on(Y, "north"),
  },
  {
    file: "juno",
    ids: [-61],
    ...github("Juno (A)/Juno (A).glb"),
    metres: 1,
    size: "about 20 m across the solar arrays",
    primary: on(Y, "earth"),
    secondary: on(X, "north"),
  },
  {
    file: "europa-clipper",
    ids: [-159],
    ...science("c/clipper_spacecraft.glb", "europa-clipper-3d-model"),
    metres: 1,
    size: "30.5 m across the solar arrays",
    primary: on(Z, "sun"),
    secondary: on(minus(Y), "earth"),
  },
  {
    file: "osiris-apex",
    ids: [-64],
    ...github(`${OSIRIS}/OSIRIS-REx.glb`),
    metres: 6.2 / 34.65,
    size: "6.2 m across the solar arrays",
    primary: on(minus(Y), "sun"),
    secondary: on(X, "earth"),
    cells: /SolarFaces/,
  },
  {
    file: "lro",
    ids: [-85],
    ...github("Lunar Reconnaissance Orbiter (B)/Lunar Reconnaissance Orbiter (B).glb"),
    metres: 1,
    size: "solar array 4.3 m long",
    primary: on(minus(Y), "sun"),
    secondary: on(minus(Z), "earth"),
  },
  {
    file: "jwst",
    ids: [-170],
    ...github("James Webb Space Telescope (B)/James Webb Space Telescope (B).glb"),
    metres: 1,
    size: "sunshield 21 m long",
    primary: on(minus(Y), "sun"),
    secondary: on(Z, "north"),
  },
  {
    file: "pioneer",
    ids: [-23, -24],
    ...github("Pioneer 10/Pioneer 10.glb"),
    metres: 1,
    size: "high-gain antenna 2.74 m across",
    primary: on(minus(Z), "earth"),
    secondary: on(Y, "north"),
  },
  {
    file: "galileo",
    ids: [-77],
    ...github("Galileo/Galileo.glb"),
    metres: 4.8 / 81.14,
    size: "high-gain antenna 4.8 m across (drawn open; in flight it never opened fully)",
    primary: on(Z, "earth"),
    secondary: on(Y, "north"),
    // The published file paints its black blankets blue-violet.
    recolour: { "bus:black": [0.13, 0.13, 0.14] },
  },
  {
    file: "cassini",
    ids: [-82],
    ...github("Cassini-Huygens (A)/Cassini-Huygens (A).glb"),
    metres: 1,
    size: "high-gain antenna 4 m across",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
  {
    file: "rosetta",
    ids: [-226],
    ...github("Rosetta/Rosetta.glb"),
    metres: 1,
    size: "32 m across the solar arrays",
    primary: on(Z, "sun"),
    secondary: on(Y, "north"),
  },
  // T-239 (VN-CAT-009): the W-048 missions NASA 3D Resources has. None with stated terms for DART, Artemis I Orion,
  // Solar Orbiter, BepiColombo, Hayabusa2, Hera, Mars Express or Tianwen-1: those keep the generic model.
  {
    file: "mro",
    ids: [-74],
    ...github("Mars Reconnaissance Orbiter (MRO) (C)/Mars Reconnaissance Orbiter (MRO) (C).glb"),
    metres: 13.6 / 13.18,
    size: "13.6 m across the solar arrays (x); cells on -y, high-gain antenna below the bus opening +y",
    primary: on(minus(Y), "sun"),
    secondary: on(Z, "north"),
  },
  {
    file: "maven",
    ids: [-202],
    ...github(
      "Mars Atmosphere and Volatile EvolutioN (MAVEN) (B)/Mars Atmosphere and Volatile EvolutioN (MAVEN) (B).glb",
    ),
    metres: 1,
    size: "high-gain antenna 2 m across; it and the cells face +y",
    primary: on(Y, "sun"),
    secondary: on(Z, "north"),
  },
  {
    file: "dawn",
    ids: [-203],
    ...github("Dawn/Dawn.glb"),
    metres: 1,
    size: "19.7 m across the solar arrays (x), cells on -z",
    primary: on(minus(Z), "sun"),
    secondary: on(Y, "north"),
  },
  {
    file: "messenger",
    ids: [-236],
    ...github(
      "MErcury Surface, Space ENvironment, GEochemistry, and Ranging (MESSENGER)/MErcury Surface, Space ENvironment, GEochemistry, and Ranging (MESSENGER).glb",
    ),
    metres: 1,
    size: "sunshade 2.6 x 2.4 m (+x; published about 2.5 x 2 m), solar arrays along z",
    primary: on(X, "sun"),
    secondary: on(Z, "north"),
  },
  {
    file: "ulysses",
    ids: [-55],
    ...github("Ulysses/Ulysses.glb"),
    metres: 72.5 / 68.03,
    size: "radio wire antenna 72.5 m tip to tip (x); high-gain antenna on +y",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
  // T-142 (VN-CAT-008): Earth satellites. Nadir-pointing ones hold their Earth-facing side on Earth.
  {
    file: "iss",
    ids: [-125544],
    ...github("International Space Station (ISS) (B)/International Space Station (ISS) (B).glb"),
    metres: 109 / 45.54,
    size: "109 m end to end across the arrays (z); modules along y, nadir -x",
    // seven 5 m discs floating 25 m beyond the modules in the source
    drop: (p) => p.material === "bendedtruss_bli1.001" && minY(p) > 40,
    primary: on(minus(X), "earth"),
    secondary: on(Z, "north"),
  },
  {
    file: "hubble",
    ids: [-120580],
    ...github("Hubble Space Telescope (A)/Hubble Space Telescope (A).glb"),
    metres: 13.2 / 525.49,
    size: "13.2 m long (y, aperture +y); solar array wings along x",
    primary: on(Z, "sun"),
    secondary: on(X, "north"),
  },
  {
    file: "goes",
    ids: [-151850, -160133],
    ...github(
      "Geostationary Operational Environmental Satellites/Geostationary Operational Environmental Satellites.glb",
    ),
    metres: 6.858 / 0.05912,
    size: "solar array of five 4.5 ft (1.37 m) panels, 6.86 m long; body then 5.7 m (published 6.1 x 5.6 x 3.9 m)",
    note: "the GOES-R series model (GOES-16 to 19 share the design)",
    primary: on(Y, "earth"),
    secondary: on(X, "north"),
  },
  {
    file: "tdrs",
    ids: [-142915],
    ...github("Tracking and Data Relay Satellites (TDRS) (B)/Tracking and Data Relay Satellites (TDRS) (B).glb"),
    metres: 1,
    size: "21.1 m across the solar arrays (x, published 21 m); antennas on +y",
    note: "the second-generation TDRS model (TDRS-H to J), the design TDRS-K to M were built to",
    primary: on(Y, "earth"),
    secondary: on(X, "north"),
  },
  {
    file: "landsat",
    ids: [-149260],
    ...github("Landsat 8/Landsat 8.glb"),
    metres: 1,
    size: "solar panel 9.8 m",
    note: "Landsat 8's model, standing in for Landsat 9 (the same design)",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
  {
    file: "suomi-npp",
    ids: [-143013],
    ...github(
      "Suomi National Polar-orbiting Partnership (Suomi NPP)/Suomi National Polar-orbiting Partnership (Suomi NPP).glb",
    ),
    metres: 1,
    size: "10.4 m deployed (JPSS-1)",
    note: "Suomi NPP's model, standing in for NOAA-20 (JPSS-1, built to the same design)",
    primary: on(Y, "earth"),
    secondary: on(Z, "north"),
  },
];
