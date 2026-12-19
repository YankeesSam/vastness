// T-257 (VN-SCN-018): night lights and atmospheric limbs. Pure maths, the twins of the GLSL in
// src/scene/bodies/atmosphere.ts (night-side fade and limb glow).

/** VN-SCN-018: the limb glow's scale height is drawn this many times its true value so that it can be seen. */
export const LIMB_EXAGGERATION = 5;

/** The shell holding the glow reaches this many (exaggerated) scale heights above the surface. */
export const SHELL_SCALE_HEIGHTS = 6;

/** Optical depth along a ray grazing the surface; the glow saturates near the surface and fades as exp(-h/H). */
export const LIMB_TAU0 = 3;

export interface Atmosphere {
  /** Horizons ID. */
  id: number;
  name: string;
  /** Scale height near the surface, km. */
  scaleHeightKm: number;
  /** Linear RGB of the lit limb. */
  colour: readonly [number, number, number];
  /** Where the scale height comes from. */
  source: string;
}

/**
 * Bodies with a limb glow. Scale heights: NASA Planetary Fact Sheets (Williams, NSSDCA) for Earth, Venus and Mars;
 * Titan's from H = RT/(Mg) with the Huygens HASI surface temperature 93.65 K (Fulchignoni et al. 2005, Nature 438,
 * 785), g = 1.352 m/s^2 and a nitrogen atmosphere's M = 28.0 g/mol. Colours are our own choice: Rayleigh blue for
 * Earth, the pale yellow of Venus's sulphuric acid haze, the pinkish dust haze of Mars, the orange of Titan's haze.
 */
export const ATMOSPHERES: readonly Atmosphere[] = [
  { id: 299, name: "Venus", scaleHeightKm: 15.9, colour: [1.0, 0.86, 0.55], source: "NASA Venus Fact Sheet" },
  { id: 399, name: "Earth", scaleHeightKm: 8.5, colour: [0.3, 0.55, 1.0], source: "NASA Earth Fact Sheet" },
  { id: 499, name: "Mars", scaleHeightKm: 11.1, colour: [0.95, 0.62, 0.48], source: "NASA Mars Fact Sheet" },
  {
    id: 606,
    name: "Titan",
    scaleHeightKm: 20.6,
    colour: [1.0, 0.62, 0.25],
    source: "RT/(Mg), Huygens HASI surface temperature (Fulchignoni et al. 2005)",
  },
];

/** The scale height of an isothermal atmosphere, km: R T / (M g). */
export function scaleHeightKm(tempK: number, molarMassKgPerMol: number, gravityMs2: number): number {
  return (8.314462618 * tempK) / (molarMassKgPerMol * gravityMs2) / 1000;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * How strongly city lights show at a point, 0 to 1, from the cosine of the Sun's angle from the zenith there: none in
 * daylight, fading in through twilight to full once the Sun is about 6 degrees below the horizon (civil dusk).
 */
export function nightLightsWeight(cosSunZenith: number): number {
  return 1 - smoothstep(-0.1, 0.05, cosSunZenith);
}

/** Opacity of the limb glow along a ray whose closest approach is h km above the surface, with scale height H km. */
export function limbGlow(hKm: number, scaleKm: number): number {
  if (hKm < 0) return 1 - Math.exp(-LIMB_TAU0);
  return 1 - Math.exp(-LIMB_TAU0 * Math.exp(-hKm / scaleKm));
}

/**
 * How brightly the Sun lights the limb at a point, 0 to 1, from the cosine of the Sun's angle from the local zenith:
 * full on the day side, a twilight arc reaching past the terminator (light scattered through the upper atmosphere).
 */
export function limbLight(cosSunZenith: number): number {
  return smoothstep(-0.25, 0.3, cosSunZenith);
}
