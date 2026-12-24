import { describe, expect, it } from "vitest";
import type { DsnFile } from "../dsn/types";
import { buildSpaceWeather } from "../spaceweather/model";
import type { DonkiFile } from "../spaceweather/types";
import { parseUtc } from "../time/scales";
import { ambientStops, nextStop, type AmbientInput } from "./ambient";

const T = parseUtc("2026-01-02T00:00:00Z");
const cme = (id: string, start: string, speed: number) => ({
  id,
  start,
  t21: start,
  speed,
  lat: 0,
  lon: 0,
  halfAngle: 30,
  enlil: null,
});
const sw = buildSpaceWeather(
  {
    credit: "",
    retrieved: "",
    rules: { analysis: "", enlil: "" },
    flareNote: null,
    cmes: [
      cme("old", "2025-11-01T00:00Z", 900),
      cme("slow", "2026-01-01T00:00Z", 400),
      cme("fast", "2026-01-01T12:00Z", 1000),
    ],
    flares: [{ id: "f", begin: "2026-01-01T23:30Z", class: "M1.2", source: null }],
    storms: [{ id: "g", start: "2026-01-01T21:00Z", kpMax: 6, kp: [["2026-01-02T00:00Z", 6]], cmes: [] }],
    shocks: [],
  } as unknown as DonkiFile,
  null,
  null,
);
const link = (craft: number, down = true) => ({
  craft,
  code: "",
  name: "",
  ...(down ? { down: { bps: 1, band: "X" } } : {}),
});
const dsn = {
  time: "2026-01-02T00:10:00Z",
  complexes: [{ id: "mdscc", name: "Madrid", lat: 40, lon: -4 }],
  dishes: [
    { name: "DSS 63", complex: "mdscc", links: [link(-31)] },
    { name: "DSS 54", complex: "mdscc", links: [link(-31), link(-61), link(-999), link(-96, false)] },
  ],
} as unknown as DsnFile;
const input: AmbientInput = {
  t: T,
  sw,
  dsn,
  craft: [
    { id: -31, name: "Voyager 1" },
    { id: -61, name: "Juno" },
    { id: -96, name: "Parker Solar Probe" },
  ],
};

describe("ambient mode", () => {
  it("VN-UI-011: target order: the Sun, storms in flight, a storm at Earth, contacts, then the other spacecraft", () => {
    const stops = ambientStops(input);
    expect(stops.map((s) => [s.key, s.target])).toEqual([
      ["sun", 10],
      ["cme:fast", 10],
      ["cme:slow", 10],
      ["storm", 399],
      ["dsn:-31", -31],
      ["dsn:-61", -61],
      ["craft:-96", -96],
    ]);
  });

  it("VN-UI-011: each stop's caption names it", () => {
    const by = new Map(ambientStops(input).map((s) => [s.key, s]));
    expect(by.get("sun")).toMatchObject({ title: "The Sun", note: "M1.2 flare in the last two hours" });
    expect(by.get("cme:fast")!.title).toBe("Solar storm on its way");
    expect(by.get("cme:fast")!.note).toMatch(/^1,000 km\/s, 0\.\d+ AU from the Sun$/);
    expect(by.get("storm")).toMatchObject({ title: "Geomagnetic storm at Earth", note: "Kp 6" });
    expect(by.get("dsn:-31")).toMatchObject({
      title: "Voyager 1",
      note: "In contact with Madrid's DSS 63 (Deep Space Network)",
    });
    expect(by.get("craft:-96")).toMatchObject({ title: "Parker Solar Probe", note: null });
  });

  it("VN-UI-011: a storm in flight is framed from outside its front", () => {
    const [, fast, slow] = ambientStops(input);
    expect(slow!.distanceKm!).toBeGreaterThan(2 * 0.2 * 149_597_870.7);
    expect(fast!.distanceKm!).toBeGreaterThan(0);
  });

  it("VN-UI-011: nothing is said of contacts away from the snapshot, or of space weather not loaded", () => {
    const later = ambientStops({ ...input, t: T + 30 * 86400 });
    expect(later.some((s) => s.key.startsWith("dsn"))).toBe(false);
    expect(ambientStops({ ...input, sw: null, dsn: null }).map((s) => s.key)).toEqual([
      "sun",
      "craft:-31",
      "craft:-61",
      "craft:-96",
    ]);
  });

  it("VN-UI-011: goes round all of them, takes in what is new, and starts again", () => {
    const seen = new Set<string>();
    const stops = ambientStops({ ...input, sw: null, dsn: null });
    const keys = Array.from({ length: 5 }, () => nextStop(stops, seen).key);
    expect(keys).toEqual(["sun", "craft:-31", "craft:-61", "craft:-96", "sun"]);
    expect(nextStop(ambientStops(input), seen).key).toBe("cme:fast");
  });
});
