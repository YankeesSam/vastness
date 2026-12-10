// T-209 (VN-INF-007): the physical facts of a natural body, as data/bodyfacts.json holds them (written by
// tools/bodyfacts from NASA NSSDCA fact sheets, JPL SSD satellite tables and the JPL Small-Body Database), and how
// the panel words them. Pure: no DOM, no Node.

/** The facts, in the order shown. */
export const FACT_KEYS = [
  "radius",
  "mass",
  "density",
  "gravity",
  "escape",
  "rotation",
  "day",
  "period",
  "tilt",
  "temperature",
  "pressure",
  "albedo",
  "moons",
] as const;

export type FactKey = (typeof FACT_KEYS)[number];

export interface Fact {
  k: FactKey;
  /** In the key's unit: km, kg, kg/m³, m/s², km/s, h, h, days, degrees, °C, bar, (none), (count). */
  v: number;
  /** A key of BodyFactsFile.sources. */
  src: string;
  /** Computed here from the source's values (mass from GM, gravity and escape speed from GM and radius). */
  derived?: true;
}

export interface FactSource {
  title: string;
  url: string;
}

export interface BodyFactsFile {
  retrieved: string;
  sources: Record<string, FactSource>;
  bodies: Record<string, Fact[]>;
}

/** G in km³/(kg s²) (CODATA 2018), to turn a GM into a mass. */
export const G_KM3 = 6.6743e-20;

export const FACT_LABEL: Record<FactKey, string> = {
  radius: "Mean radius",
  mass: "Mass",
  density: "Mean density",
  gravity: "Surface gravity",
  escape: "Escape speed",
  rotation: "Rotation period",
  day: "Length of day",
  period: "Orbital period",
  tilt: "Axial tilt",
  temperature: "Mean temperature",
  pressure: "Surface pressure",
  albedo: "Albedo",
  moons: "Known moons",
};

function sig(v: number, digits: number): string {
  return Number(v.toPrecision(digits)).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

const SUPER: Record<string, string> = {
  "-": "⁻",
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

/** 3.30e23 as "3.30 × 10²³". */
export function scientific(v: number, digits = 3): string {
  const [m, e] = v.toExponential(digits - 1).split("e");
  const exp = String(Number(e));
  return `${m} × 10${[...exp].map((c) => SUPER[c] ?? c).join("")}`;
}

function duration(hours: number): string {
  const h = Math.abs(hours);
  if (h < 48) return `${sig(h, 4)} h`;
  return `${sig(h / 24, 4)} days`;
}

/** The value as the panel shows it, with its unit. */
export function formatFact(f: Fact): string {
  switch (f.k) {
    case "radius":
      return `${sig(f.v, f.v >= 1000 ? 6 : 4)} km`;
    case "mass":
      return `${scientific(f.v)} kg`;
    case "density":
      return `${sig(f.v, 4)} kg/m³`;
    case "gravity":
      return f.v < 0.01 ? `${scientific(f.v)} m/s²` : `${sig(f.v, 3)} m/s²`;
    case "escape":
      return f.v < 0.01 ? `${sig(f.v * 1000, 3)} m/s` : `${sig(f.v, 3)} km/s`;
    case "rotation":
      return `${duration(f.v)}${f.v < 0 ? " (retrograde)" : ""}`;
    case "day":
      return duration(f.v);
    case "period": {
      const years = f.v / 365.25;
      return f.v >= 1000 ? `${sig(years, years >= 1000 ? 3 : 4)} years` : `${sig(f.v, 4)} days`;
    }
    case "tilt":
      return `${sig(f.v, 4)}°`;
    case "temperature":
      return `${sig(f.v, 3)} °C`;
    case "pressure":
      return f.v === 0 ? "none (trace)" : `${sig(f.v, 3)} bar`;
    case "albedo":
      return sig(f.v, 3);
    case "moons":
      return String(f.v);
  }
}
