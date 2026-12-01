// T-096: the spacecraft models NASA publishes, what each is drawn for, its true size and its conventional attitude. No
// model with stated terms was found for JUICE (ESA's SPICE archive has one without a licence), Lucy, Psyche (third-party
// only) and CAPSTONE on 2026-12-01: those keep the generic model.

import type { Axis, Target } from "./build.ts";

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
];
