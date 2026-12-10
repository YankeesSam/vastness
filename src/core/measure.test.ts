import { describe, expect, it } from "vitest";
import { AU_KM, C_KM_S } from "./constants";
import { formatDuration, measure, TRAVEL_SPEEDS, travelTimes } from "./measure";

describe("measure", () => {
  it("VN-INF-009: distance and one-way light-time between two states", () => {
    const a = [AU_KM, 0, 0, 0, 30, 0];
    const b = [0, 1.5 * AU_KM, 0, -24, 0, 0];
    const m = measure(a, b);
    expect(m.km).toBeCloseTo(Math.hypot(1, 1.5) * AU_KM, 3);
    // 1 AU of light-time is 499.004784 s (AU / c, both exact)
    expect(m.lightTimeS).toBeCloseTo(Math.hypot(1, 1.5) * 499.004784, 3);
    expect(measure(a, a).km).toBe(0);
  });
});

describe("travel times", () => {
  it("VN-INF-010: the six speeds named by the requirement, slowest first", () => {
    expect(TRAVEL_SPEEDS.map((s) => [s.name, s.kmS])).toEqual([
      ["On foot", 5 / 3600],
      ["By car", 100 / 3600],
      ["By airliner", 900 / 3600],
      ["Voyager 1", 17],
      ["Parker Solar Probe", 191.7],
      ["Light", C_KM_S],
    ]);
  });

  it("VN-INF-010: time to cross a distance at each speed", () => {
    // Earth-Moon mean distance 384,400 km: at 5 km/h 76,880 h; light 1.282 s
    const t = travelTimes(384_400);
    expect(t[0]!.seconds).toBeCloseTo((384_400 / 5) * 3600, 3);
    expect(t[5]!.seconds).toBeCloseTo(384_400 / C_KM_S, 9);
    expect(t.map((x) => x.name)).toEqual(TRAVEL_SPEEDS.map((s) => s.name));
  });

  it("VN-INF-010: durations are written in the largest sensible unit", () => {
    expect(formatDuration(1.2822)).toBe("1.3 s");
    expect(formatDuration(42)).toBe("42 s");
    expect(formatDuration(499)).toBe("8 min 19 s");
    expect(formatDuration(3 * 3600 + 25 * 60 + 40)).toBe("3 h 26 min");
    expect(formatDuration(9 * 86400 + 5 * 3600)).toBe("9 days 5 h");
    expect(formatDuration(1 * 86400)).toBe("1 day 0 h");
    // a year is 365.25 days (Julian year)
    expect(formatDuration(8.77 * 365.25 * 86400)).toBe("8.77 years");
    expect(formatDuration(1 * 365.25 * 86400)).toBe("1.00 year");
    expect(formatDuration(3456.4 * 365.25 * 86400)).toBe("3,456 years");
    expect(formatDuration(2.5e6 * 365.25 * 86400)).toBe("2.5 million years");
    expect(formatDuration(0)).toBe("0 s");
  });
});
