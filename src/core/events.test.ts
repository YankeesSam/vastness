import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { findEvents, loadWindow, minimise, positionsFrom, stepEvent, zeroCrossings, type SkyEvent } from "./events";
import { formatUtc, parseUtc } from "./time/scales";

// T-245 (VN-INF-021): events found on the shipped ephemeris (F3) against NASA's published times. Greatest eclipse from
// the NASA Eclipse Web Site (F. Espenak, eclipse.gsfc.nasa.gov, UT): total solar 2017-08-21 18:25:32 and 2024-04-08
// 18:17:16, annular 2023-10-14 17:59:26 and 2024-10-02 18:44:59; total lunar 2025-03-14 06:58:43 and 2025-09-07
// 18:11:48, penumbral 2024-03-25 07:12:51, partial 2024-09-18 02:44:18. Mars at opposition 2025-01-16 (NASA).

const root = new URL("../../", import.meta.url);
const dir = new URL("public/ephem/", root);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const MIN = 60;
const DAY = 86_400;

async function eventsIn(from: string, to: string): Promise<SkyEvent[]> {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const start = parseUtc(from);
  const end = parseUtc(to);
  await loadWindow(eph, start, end);
  return findEvents(positionsFrom(eph), start, end, [], (id) => eph.has(id));
}

const near = (events: SkyEvent[], kind: SkyEvent["kind"], utc: string): SkyEvent => {
  const t = parseUtc(utc);
  const e = events.filter((x) => x.kind === kind).sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t))[0];
  if (!e) throw new Error(`no ${kind} near ${utc}`);
  return e;
};

describe("events on F3", () => {
  it("VN-INF-021: the total solar eclipses of 2017-08-21 and 2024-04-08 within 10 minutes of NASA's greatest eclipse", async () => {
    const ev = await eventsIn("2017-01-01", "2017-12-31");
    const e17 = near(ev, "solar-eclipse", "2017-08-21T18:25:32Z");
    expect(Math.abs(e17.t - parseUtc("2017-08-21T18:25:32Z")), formatUtc(e17.t)).toBeLessThan(10 * MIN);
    expect(e17.label).toBe("Total solar eclipse");
    const ev24 = await eventsIn("2024-01-01", "2024-12-31");
    const e24 = near(ev24, "solar-eclipse", "2024-04-08T18:17:16Z");
    expect(Math.abs(e24.t - parseUtc("2024-04-08T18:17:16Z")), formatUtc(e24.t)).toBeLessThan(10 * MIN);
    expect(e24.label).toBe("Total solar eclipse");
    // 2024 had two solar eclipses, the other annular, and two lunar: penumbral in March, partial in September
    expect(ev24.filter((e) => e.kind === "solar-eclipse").map((e) => e.label)).toEqual([
      "Total solar eclipse",
      "Annular solar eclipse",
    ]);
    const oct = near(ev24, "solar-eclipse", "2024-10-02T18:44:59Z");
    expect(Math.abs(oct.t - parseUtc("2024-10-02T18:44:59Z"))).toBeLessThan(10 * MIN);
    const lunar24 = ev24.filter((e) => e.kind === "lunar-eclipse");
    expect(lunar24.map((e) => e.label)).toEqual(["Penumbral lunar eclipse", "Partial lunar eclipse"]);
    expect(Math.abs(lunar24[0]!.t - parseUtc("2024-03-25T07:12:51Z"))).toBeLessThan(10 * MIN);
    expect(Math.abs(lunar24[1]!.t - parseUtc("2024-09-18T02:44:18Z"))).toBeLessThan(10 * MIN);
  });

  it("VN-INF-021: the total lunar eclipses of 2025-03-14 and 2025-09-07 within 10 minutes; Mars' opposition of 2025-01-16 within a day", async () => {
    const ev = await eventsIn("2025-01-01", "2025-12-31");
    for (const utc of ["2025-03-14T06:58:43Z", "2025-09-07T18:11:48Z"]) {
      const e = near(ev, "lunar-eclipse", utc);
      expect(Math.abs(e.t - parseUtc(utc)), formatUtc(e.t)).toBeLessThan(10 * MIN);
      expect(e.label).toBe("Total lunar eclipse");
    }
    const mars = ev.filter((e) => e.kind === "opposition" && e.bodies[0] === 499);
    expect(mars).toHaveLength(1);
    expect(Math.abs(mars[0]!.t - parseUtc("2025-01-16T12:00:00Z")), formatUtc(mars[0]!.t)).toBeLessThan(DAY);
    expect(mars[0]!.label).toBe("Mars at opposition");
    // the annular eclipse of 2023-10-14 is annular, not total
    const ev23 = await eventsIn("2023-10-01", "2023-10-31");
    const a = near(ev23, "solar-eclipse", "2023-10-14T17:59:26Z");
    expect(a.label).toBe("Annular solar eclipse");
    expect(Math.abs(a.t - parseUtc("2023-10-14T17:59:26Z"))).toBeLessThan(10 * MIN);
  });

  it("VN-INF-021: conjunctions with the Sun and between planets; catalog flybys join by date; events are in order", async () => {
    // Venus inferior conjunction 2025-03-23; the Jupiter-Venus conjunction of 2023-03-01/02 (0.5 deg)
    const ev = await eventsIn("2023-02-15", "2023-03-15");
    const jv = ev.find((e) => e.kind === "conjunction" && e.label === "Venus and Jupiter in conjunction");
    expect(jv).toBeDefined();
    expect(Math.abs(jv!.t - parseUtc("2023-03-02T00:00:00Z"))).toBeLessThan(DAY);
    const ev25 = await eventsIn("2025-03-01", "2025-04-15");
    const vi = ev25.find((e) => e.label === "Venus at inferior conjunction with the Sun");
    expect(vi).toBeDefined();
    expect(Math.abs(vi!.t - parseUtc("2025-03-23T01:00:00Z"))).toBeLessThan(DAY);
    // Mercury's conjunctions with the Sun alternate inferior and superior
    const ev17 = await eventsIn("2017-01-01", "2017-12-31");
    const merc = ev17.filter((e) => e.kind === "conjunction" && e.bodies[0] === 199 && e.bodies[1] === 10);
    expect(merc.length).toBeGreaterThanOrEqual(5);
    for (let k = 1; k < merc.length; k++)
      expect(merc[k]!.label.includes("inferior")).not.toBe(merc[k - 1]!.label.includes("inferior"));
    // Mercury's transit of 2019-11-11 is an inferior conjunction (15:20 UT, NASA)
    const ev19 = await eventsIn("2019-11-01", "2019-11-20");
    const transit = ev19.find((e) => e.label === "Mercury at inferior conjunction with the Sun");
    expect(Math.abs(transit!.t - parseUtc("2019-11-11T15:20:00Z"))).toBeLessThan(2 * 3600);
    expect(ev25.map((e) => e.t)).toEqual([...ev25.map((e) => e.t)].sort((x, y) => x - y));

    const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
    const start = parseUtc("1979-03-01");
    const end = parseUtc("1979-03-31");
    await loadWindow(eph, start, end);
    const flyby = findEvents(positionsFrom(eph), start, end, [
      { id: -31, name: "Voyager 1", date: "1979-03-05", kind: "flyby", label: "Jupiter flyby" },
      { id: -31, name: "Voyager 1", date: "1977-09-05", kind: "milestone", label: "Launch" },
    ]).filter((e) => e.kind === "flyby");
    expect(flyby).toEqual([
      { t: parseUtc("1979-03-05T00:00:00Z"), kind: "flyby", label: "Voyager 1: Jupiter flyby", bodies: [-31] },
    ]);
  });
});

describe("events search helpers", () => {
  it("VN-INF-021: zero crossings refine to the tolerance and skip the +-180 degree wrap; minimise finds a minimum", () => {
    const f = (t: number): number => Math.atan2(Math.sin((t - 1000) / 500), Math.cos((t - 1000) / 500));
    const z = zeroCrossings(f, 0, 4000, 300, 1);
    // zero at 1000 (and the wrap at 1000 + 500 pi is not a crossing)
    expect(z).toHaveLength(1);
    expect(Math.abs(z[0]! - 1000)).toBeLessThan(1);
    expect(minimise((t) => (t - 3.3) ** 2, 0, 10, 1e-6)).toBeCloseTo(3.3, 5);
  });

  it("VN-INF-021: next and previous step strictly past the time shown", () => {
    const ev = [10, 20, 30].map((t) => ({ t, kind: "flyby" as const, label: String(t), bodies: [] }));
    expect(stepEvent(ev, 20, 1)!.t).toBe(30);
    expect(stepEvent(ev, 20, -1)!.t).toBe(10);
    expect(stepEvent(ev, 30, 1)).toBeUndefined();
    expect(stepEvent(ev, 5, -1)).toBeUndefined();
  });
});
