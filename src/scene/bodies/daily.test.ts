import { describe, expect, it } from "vitest";
import { tdbFromIso } from "../../core/spaceweather/cme";
import { EARTH_DAYS, earthDayAt, MAX_GAP_DAYS } from "./daily";

describe("daily Earth imagery (T-118)", () => {
  it("VN-EXT-016: the nearest shipped day within MAX_GAP_DAYS; the base map elsewhere", () => {
    expect(EARTH_DAYS.length).toBeGreaterThan(0);
    const may10 = EARTH_DAYS.findIndex((d) => d.date === "2024-05-10");
    expect(may10).toBeGreaterThanOrEqual(0);
    expect(EARTH_DAYS[may10]!.file).toBe("earth/gibs/20240510.jpg");
    // the Kp 9 storm afternoon shows that day's clouds
    expect(earthDayAt(tdbFromIso("2024-05-10T20:00Z"))).toBe(may10);
    // half a day either side of the day's midday still picks it over its neighbours
    expect(earthDayAt(tdbFromIso("2024-05-11T00:00Z"))).toBe(may10);
    // before the first and after the last day, only within the gap
    const first = EARTH_DAYS[0]!.t;
    const last = EARTH_DAYS.at(-1)!.t;
    const day = 86400;
    expect(earthDayAt(first - (MAX_GAP_DAYS - 1) * day)).toBe(0);
    expect(earthDayAt(first - (MAX_GAP_DAYS + 1) * day)).toBe(-1);
    expect(earthDayAt(last + (MAX_GAP_DAYS + 1) * day)).toBe(-1);
    // the series leaves no gap longer than twice MAX_GAP_DAYS inside the span
    for (let i = 1; i < EARTH_DAYS.length; i++)
      expect(EARTH_DAYS[i]!.t - EARTH_DAYS[i - 1]!.t).toBeLessThanOrEqual(2 * MAX_GAP_DAYS * day);
  });
});
