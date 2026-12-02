import { presetCamera } from "../../core/camera/presets";
import type { TourStep } from "./tour";

// VN-SCL-006: the tour's steps. Provisional text until T-060 moves it to docs/content/tour.md for the user's review.
// Steps keep the current time and set only the rate, so the tour works on any date.

export const TOUR_STEPS: readonly TourStep[] = [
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
