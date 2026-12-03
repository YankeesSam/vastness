import { describe, expect, it } from "vitest";
import { AURORA_MIN } from "../../src/core/spaceweather/aurora";
import { buildOvation } from "./ovation";

// A synthetic OVATION map in SWPC's own shape (json/ovation_aurora_latest.json): [lon, lat, aurora] for every whole
// degree, lon 0..359 east, lat -90..90; an oval at 65 N and 70 S and 1-2 percent noise everywhere else.
function map(): Record<string, unknown> {
  const coordinates: number[][] = [];
  for (let lon = 0; lon < 360; lon++)
    for (let lat = -90; lat <= 90; lat++) {
      let v = (lon + lat + 180) % 3 === 0 ? 2 : 1;
      if (lat === 65) v = lon === 100 ? 87 : 30;
      if (lat === -70) v = 12;
      coordinates.push([lon, lat, v]);
    }
  return {
    "Observation Time": "2026-12-03T13:00:00Z",
    "Forecast Time": "2026-12-03T14:14:00Z",
    "Data Format": "[Longitude, Latitude, Aurora]",
    coordinates,
    type: "MultiPoint",
  };
}

const meta = { retrieved: "2026-12-03", source: "s", credit: "c" };

describe("SWPC OVATION aurora (T-120)", () => {
  it("VN-EXT-018: keeps the rows that reach the shown minimum, values by east longitude", () => {
    const f = buildOvation(map(), meta);
    expect(f.observed).toBe("2026-12-03T13:00Z");
    expect(f.forecast).toBe("2026-12-03T14:14Z");
    expect(f.lats).toEqual([-70, 65]);
    expect(f.rows[1]!.length).toBe(360);
    expect(f.rows[1]![100]).toBe(87);
    expect(f.rows[1]![101]).toBe(30);
    expect(f.rows[0]![0]).toBe(12);
    // the noise rows are dropped, and the largest dropped value is recorded below the minimum
    expect(f.droppedMax).toBe(2);
    expect(f.droppedMax).toBeLessThan(AURORA_MIN);
    expect(f.rule).toContain(String(AURORA_MIN));
  });

  it("VN-EXT-018: a map that is not the full 1 degree grid is refused", () => {
    const m = map();
    (m.coordinates as number[][]).pop();
    expect(() => buildOvation(m, meta)).toThrow(/grid/);
    expect(() => buildOvation({ ...map(), "Forecast Time": "soon" }, meta)).toThrow(/time/);
  });
});
