import { AU_KM } from "../../core/constants";
import { presetCamera } from "../../core/camera/presets";
import { boundary, LY_AU } from "../../core/heliosphere";
import { travelYears, yearsText, type JourneyFacts } from "../../core/journey";
import { LY_PC, NEIGHBOURS, neighbourPc } from "../../core/neighbours";
import source from "../../../docs/content/tour.md?raw";
import { fillText, parseTourText } from "./content";
import type { TourStep } from "./tour";

// VN-SCL-006: the tour's steps: what each does to the view is here, its words in docs/content/tour.md (T-060),
// filled with the numbers worked out below. Steps keep the current time and set only the rate, so the tour works on
// any date.

const TEXT = parseTourText(source);

/** A step's title and text from tour.md, its braces filled. */
function words(id: string, values: Readonly<Record<string, string>> = {}): { title: string; body: string } {
  const t = TEXT.get(id);
  if (!t) throw new Error(`tour.md: no step ${id}`);
  return { title: t.title, body: fillText(t.body, values) };
}

const NEAR_STEPS: readonly TourStep[] = [
  {
    id: "light-earth",
    ...words("light-earth"),
    camera: presetCamera("inner"),
    time: { rate: 60, paused: false },
    layers: { orbits: true, labels: true },
    scale: "true",
    pulse: 10,
  },
  {
    id: "light-neptune",
    ...words("light-neptune"),
    camera: presetCamera("outer"),
    time: { rate: 3600, paused: false },
    pulse: 10,
  },
  {
    id: "planet-gaps",
    ...words("planet-gaps"),
    camera: presetCamera("outer"),
    time: { rate: 1, paused: true },
    pulse: null,
    select: 599,
  },
  {
    id: "voyager-signal",
    ...words("voyager-signal"),
    camera: presetCamera("heliopause"),
    time: { rate: 1, paused: true },
    select: -31,
  },
];

// T-143 (VN-SCL-006): on out past the heliopause and the Oort cloud to the nearest stars. Every number is worked out:
// the shells' sizes from core/heliosphere.ts, the distances from SIMBAD (data/neighbours.json), the speeds from the
// ephemeris (core/journey.ts). Until the speeds are worked out (facts null) the comparison is left out.

const idOf = (name: string): number => NEIGHBOURS.find((s) => s.name === name)!.id;
const PROXIMA = idOf("Proxima Centauri");
const ALPHA_A = idOf("Alpha Centauri A");
const lyOf = (id: number) => neighbourPc(NEIGHBOURS.find((s) => s.id === id)!) * LY_PC;
const au = (x: number) => `${x.toLocaleString("en-US")} AU`;
const one = (x: number) => x.toFixed(1);
const two = (x: number) => x.toFixed(2);

function starSteps(f: JourneyFacts | null): TourStep[] {
  const hp = boundary("heliopause").noseAu;
  const oi = boundary("oort-inner").noseAu;
  const oo = boundary("oort-outer").noseAu;
  const ly = lyOf(PROXIMA);
  const alphaLy = lyOf(ALPHA_A);
  const proxima = words("proxima", { proxima_ly: two(ly), proxima_light: yearsText(ly) });
  const compare =
    f === null
      ? ""
      : words("proxima-compare", {
          voyager_kms: one(f.voyagerKmS),
          voyager_years: yearsText(travelYears(ly, f.voyagerKmS)),
          parker_kms: String(Math.round(f.parkerKmS)),
          parker_years: yearsText(travelYears(ly, f.parkerKmS)),
        }).body;
  return [
    {
      id: "heliopause",
      ...words("heliopause", { heliopause_au: au(hp) }),
      camera: { target: 10, distanceKm: 670 * AU_KM, azimuth: 0, elevation: 0.35 },
      time: { rate: 1, paused: true },
      layers: { heliosphere: true },
      select: null,
    },
    {
      id: "oort-cloud",
      ...words("oort-cloud", { oort_inner_au: au(oi), oort_outer_au: au(oo), oort_outer_ly: one(oo / LY_AU) }),
      camera: { target: 10, distanceKm: 670_000 * AU_KM, azimuth: 0, elevation: 0.35 },
      layers: { heliosphere: true },
    },
    {
      id: "proxima",
      title: proxima.title,
      body: compare ? `${proxima.body} ${compare}` : proxima.body,
      camera: { target: PROXIMA, distanceKm: 1.2e14, azimuth: 0, elevation: 0.35 },
      select: PROXIMA,
    },
    {
      id: "alpha-centauri",
      ...words("alpha-centauri", { alpha_ly: two(alphaLy) }),
      camera: { target: ALPHA_A, distanceKm: 1e13, azimuth: 0.6, elevation: 0.35 },
      select: ALPHA_A,
    },
  ];
}

/** VN-SCL-006: the whole walkthrough, with the star steps' comparisons once the facts are worked out. */
export function tourSteps(f: JourneyFacts | null): TourStep[] {
  return [...NEAR_STEPS, ...starSteps(f)];
}

export const TOUR_STEPS: readonly TourStep[] = tourSteps(null);
