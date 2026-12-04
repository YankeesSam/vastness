import { AU_KM } from "../../core/constants";
import { presetCamera } from "../../core/camera/presets";
import { boundary, LY_AU } from "../../core/heliosphere";
import { travelYears, yearsText, type JourneyFacts } from "../../core/journey";
import { LY_PC, NEIGHBOURS, neighbourPc } from "../../core/neighbours";
import type { TourStep } from "./tour";

// VN-SCL-006: the tour's steps. Provisional text until T-060 moves it to docs/content/tour.md for the user's review.
// Steps keep the current time and set only the rate, so the tour works on any date.

const NEAR_STEPS: readonly TourStep[] = [
  {
    id: "light-earth",
    title: "Light leaves the Sun",
    body: "The ring spreading from the Sun moves at the speed of light. It takes about 8 minutes 20 seconds to reach Earth, 150 million km away. Time here runs at one minute per second.",
    camera: presetCamera("inner"),
    time: { rate: 60, paused: false },
    layers: { orbits: true, labels: true },
    scale: "true",
    pulse: 10,
  },
  {
    id: "light-neptune",
    title: "Out to Neptune",
    body: "The same light needs about 4 hours to reach Neptune, 30 times farther out than Earth. Time now runs at one hour per second.",
    camera: presetCamera("outer"),
    time: { rate: 3600, paused: false },
    pulse: 10,
  },
  {
    id: "planet-gaps",
    title: "Planets beside the gaps",
    body: "Jupiter, the largest planet, is 143,000 km across. About 5,400 Jupiters would fit side by side between it and the Sun. In true scale every planet here is smaller than a pixel.",
    camera: presetCamera("outer"),
    time: { rate: 1, paused: true },
    pulse: null,
    select: 599,
  },
  {
    id: "voyager-signal",
    title: "Voyager 1's signal",
    body: "Voyager 1, launched in 1977, is the farthest spacecraft from Earth. Its radio signal, moving at the speed of light, takes most of a day to reach us.",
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
  const compare =
    f === null
      ? ""
      : ` Voyager 1, moving out at ${one(f.voyagerKmS)} km/s, would need ${yearsText(travelYears(ly, f.voyagerKmS))}. Even Parker Solar Probe at its record ${Math.round(f.parkerKmS)} km/s, reached close to the Sun in December 2024, would need ${yearsText(travelYears(ly, f.parkerKmS))}.`;
  return [
    {
      id: "heliopause",
      title: "Past the heliopause",
      body: `About ${au(hp)} out, the Sun's wind gives way to the gas between the stars: the heliopause, which Voyager 1 crossed in 2012 and Voyager 2 in 2018. The shells mark the termination shock, the heliopause and the bow wave ahead of them.`,
      camera: { target: 10, distanceKm: 670 * AU_KM, azimuth: 0, elevation: 0.35 },
      time: { rate: 1, paused: true },
      layers: { heliosphere: true },
      select: null,
    },
    {
      id: "oort-cloud",
      title: "The Oort cloud",
      body: `Far beyond, from about ${au(oi)} to ${au(oo)} (${one(oo / LY_AU)} light-years), a vast cloud of icy bodies is thought to surround the Sun: the source of the long-period comets. None has been seen out there; the points are a model.`,
      camera: { target: 10, distanceKm: 670_000 * AU_KM, azimuth: 0, elevation: 0.35 },
      layers: { heliosphere: true },
    },
    {
      id: "proxima",
      title: "The nearest star",
      body: `Proxima Centauri, a small red star, is ${two(ly)} light-years away: its light takes ${yearsText(ly)} to reach us.${compare}`,
      camera: { target: PROXIMA, distanceKm: 1.2e14, azimuth: 0, elevation: 0.35 },
      select: PROXIMA,
    },
    {
      id: "alpha-centauri",
      title: "Alpha Centauri",
      body: `Proxima's neighbours Alpha Centauri A and B, two stars much like the Sun orbiting each other, are ${two(alphaLy)} light-years away. Proxima is bound to the pair. Beyond them lie hundreds of billions more stars in our galaxy alone.`,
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
