import models from "../../../data/models.json";

// T-096 (VN-CAT-006): which spacecraft have a published model (data/models.json, public/models), its true bounding
// radius and its conventional attitude. Pure: no three.js.

export type Target = "sun" | "earth" | "north";

export interface CraftModel {
  key: string;
  /** Path below the app's base. */
  path: string;
  radiusKm: number;
  primary: { axis: number[]; target: Target };
  secondary: { axis: number[]; target: Target };
}

export const CRAFT_MODELS: ReadonlyMap<number, CraftModel> = new Map(
  Object.entries(models.models).flatMap(([key, e]) => {
    const m: CraftModel = {
      key,
      path: `models/${e.file}`,
      radiusKm: e.radius_m / 1000,
      primary: e.primary as CraftModel["primary"],
      secondary: e.secondary as CraftModel["secondary"],
    };
    return e.ids.map((id): [number, CraftModel] => [id, m]);
  }),
);
