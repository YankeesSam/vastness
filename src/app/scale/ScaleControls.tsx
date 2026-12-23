import type { ReactNode } from "react";
import { CLASS_FACTOR, MAJOR_MOON_FACTOR, type ScaleMode } from "../../core/scale/mapping";
import { DRAWN_BODIES, SCALE_TABLE } from "../../scene/bodies/positions";
import type { Layer } from "../store/view";
import { useView, viewStore } from "../store/view";

// VN-SCL-001, VN-SCL-002: the scale mode switch, the on-screen note of the exaggeration factors, and the layer
// switches (markers and labels off show the emptiness at true scale).

const MOON_STRETCH = SCALE_TABLE.stretch[DRAWN_BODIES.findIndex((b) => b.horizonsId === 301)]!;

/** VN-SCL-002: the factors, as shown under the view in exaggerated scale. */
export const FACTOR_NOTE =
  `Exaggerated scale: Sun ×${CLASS_FACTOR.star}, rocky planets and Moon ×${CLASS_FACTOR.terrestrial}, ` +
  `giant planets ×${CLASS_FACTOR.giant}, their moons ×${MAJOR_MOON_FACTOR}; the Moon's distance ×${Math.round(MOON_STRETCH)}. Distances between ` +
  `planets are true.`;

export function ScaleSelect({ className }: { className?: string | undefined }) {
  const scale = useView((s) => s.scale);
  return (
    <label className={className}>
      <span>Scale</span>
      <select
        aria-label="Scale mode"
        value={scale}
        onChange={(e) => viewStore.getState().setScale(e.target.value as ScaleMode)}
      >
        <option value="true">True scale</option>
        <option value="exaggerated">Exaggerated</option>
      </select>
    </label>
  );
}

export function ScaleNote({ className }: { className?: string | undefined }) {
  const scale = useView((s) => s.scale);
  if (scale !== "exaggerated") return null;
  return (
    <p className={className} role="note">
      {FACTOR_NOTE}
    </p>
  );
}

const NAMES: Record<Layer, string> = {
  bodies: "Bodies",
  textures: "Surface textures",
  markers: "Markers",
  labels: "Labels",
  orbits: "Orbits",
  trails: "Trails",
  callouts: "Distances to the Sun and Earth",
  stars: "Stars",
  milkyway: "Milky Way",
  spaceweather: "Space weather (CMEs, flares, solar wind)",
  comets: "Comets and their tails",
  dwarfs: "Dwarf planets",
  asteroids: "Mission asteroids",
  smallbodies: "Asteroids and Kuiper belt (approximate)",
  moons: "Major moons",
  names: "Surface names",
  topography: "Topography (elevation colours)",
  dsn: "Deep Space Network (snapshot)",
  hazard: "Impact hazard (Sentry, Scout, fireballs)",
  heliosphere: "Heliosphere and Oort cloud",
  exoplanets: "Exoplanet hosts",
  gravity: "Lagrange points and Hill spheres",
  lighttime: "Where Earth sees them (light-time)",
  lightsphere: "Light sphere and radio bubble",
  constellations: "Constellations",
  transitzone: "Earth's transit zone",
  meteors: "Meteor shower streams",
  habitable: "Habitable zone and frost line",
  wobble: "Sun's wobble",
  uncertainty: "Orbit uncertainty clouds",
  beyond: "Beyond the solar system",
  currentsheet: "Sun's magnetic sheet (current sheet)",
  dust: "Dust cloud and dust rings",
  ism: "Local cloud and Local Bubble",
};

/** VN-UI-003 (T-152): the layers in the groups the Layers popover shows them in; each layer in exactly one. */
export const LAYER_GROUPS: readonly (readonly [string, readonly Layer[]])[] = [
  [
    "Draw",
    ["bodies", "textures", "markers", "labels", "orbits", "trails", "callouts", "stars", "milkyway", "constellations"],
  ],
  ["Objects", ["moons", "dwarfs", "asteroids", "comets", "smallbodies", "exoplanets"]],
  ["Surfaces", ["topography", "names"]],
  [
    "Data",
    [
      "spaceweather",
      "dsn",
      "hazard",
      "heliosphere",
      "gravity",
      "lighttime",
      "lightsphere",
      "transitzone",
      "meteors",
      "habitable",
      "wobble",
      "uncertainty",
      "beyond",
      "currentsheet",
      "dust",
      "ism",
    ],
  ],
];

/**
 * VN-SCL-001, VN-SCN-003: each layer can be turned off; grouped in fieldsets (T-152). `after` puts extra controls
 * under a layer's switch (the trail range under Trails).
 */
export function LayerGroups({
  className,
  after,
}: {
  className?: string | undefined;
  after?: Partial<Record<Layer, ReactNode>> | undefined;
}) {
  const layers = useView((s) => s.layers);
  return (
    <>
      {LAYER_GROUPS.map(([legend, group]) => (
        <fieldset key={legend} className={className}>
          <legend>{legend}</legend>
          <ul>
            {group.map((layer) => (
              <li key={layer}>
                <label>
                  <input
                    type="checkbox"
                    checked={layers[layer]}
                    onChange={(e) => viewStore.getState().setLayer(layer, e.target.checked)}
                  />
                  <span>{NAMES[layer]}</span>
                </label>
                {after?.[layer]}
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
    </>
  );
}
