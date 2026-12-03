import type { MeshLambertMaterial, Texture } from "three";
import gibs from "../../../data/gibs.json";
import { tdbFromIso } from "../../core/spaceweather/cme";
import { nearestIndex } from "../../core/spaceweather/sunimage";

// T-118 (VN-EXT-016): the NASA GIBS true-colour Earth of the shipped day nearest the time shown (data/gibs.json,
// public/earth/gibs), drawn in place of Earth's base map while that day is within MAX_GAP_DAYS; the base map fills
// the day's no-data pixels (polar night, swath gaps) and is drawn alone elsewhere.

/** Beyond this many days from the nearest shipped day Earth keeps its base map. */
export const MAX_GAP_DAYS = 120;

export const EARTH_DAYS = gibs.images.map((i) => ({
  date: i.date,
  file: `earth/gibs/${i.file}`,
  /** Midday UTC of the day (the daily composite spans the day). */
  t: tdbFromIso(`${i.date}T12:00Z`),
}));

const TIMES = Float64Array.from(EARTH_DAYS, (d) => d.t);

/** Image index (EARTH_DAYS) to its file, for BodyTextures. */
export const EARTH_DAY_FILES: ReadonlyMap<number, string> = new Map(EARTH_DAYS.map((d, i) => [i, d.file]));

/** The index of the day shown at TDB time t, or -1 for the base map. */
export function earthDayAt(t: number): number {
  const i = nearestIndex(TIMES, t);
  if (i < 0 || Math.abs(TIMES[i]! - t) > MAX_GAP_DAYS * 86400) return -1;
  return i;
}

/** Per frame: 1 while the day's image is Earth's map, with the base map to fill its no-data pixels. */
export interface DailyUniforms {
  dailyOn: { value: number };
  dailyBase: { value: Texture | null };
}

export function dailyUniforms(): DailyUniforms {
  return { dailyOn: { value: 0 }, dailyBase: { value: null } };
}

/**
 * Adds the day-image blend to Earth's (shadowed Lambert) material: where the day's map is black (no data) the base
 * map shows through. Both maps are sRGB, so the test is on linear values: GIBS draws no data as 0, the darkest
 * imaged ocean is about 0.02.
 */
export function withDailyBlend(m: MeshLambertMaterial, u: DailyUniforms): void {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, u);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float dailyOn;\nuniform sampler2D dailyBase;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
#ifdef USE_MAP
if (dailyOn > 0.5) {
  float dailyData = smoothstep(0.003, 0.012, max(sampledDiffuseColor.r, max(sampledDiffuseColor.g, sampledDiffuseColor.b)));
  diffuseColor.rgb = mix(diffuse * texture2D(dailyBase, vMapUv).rgb, diffuseColor.rgb, dailyData);
}
#endif`,
      );
  };
  m.customProgramCacheKey = () => "earth-daily";
}
