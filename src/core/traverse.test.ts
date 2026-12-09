import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANDINGS } from "./landings";
import { parseUtc } from "./time/scales";
import {
  bodyFixedUnit,
  createRoverState,
  distanceText,
  drivenText,
  precisionNote,
  readTraverse,
  roverAt,
  TRAVERSE_SITES,
  type TraverseFile,
} from "./traverse";

const SOL = 88775.244;
const file = (points: number[][]): TraverseFile => ({
  site: 8000044,
  name: "Curiosity",
  source: "https://example.org/x.json",
  credit: "NASA/JPL-Caltech",
  retrieved: "2026-12-04",
  landingUtc: "2012-08-06T05:17:57Z",
  solSeconds: SOL,
  points,
});

describe("rover traverse (VN-EXT-031)", () => {
  const tr = readTraverse(
    file([
      [5, -4.5, 137.4, 0],
      [10, -4.6, 137.5, 1000],
      [20, -4.8, 137.3, 3000],
    ]),
  );
  const landing = parseUtc("2012-08-06T05:17:57");

  it("VN-EXT-031: a waypoint's time is the landing plus its sols", () => {
    expect(tr.landing).toBe(landing);
    expect(tr.t[1]).toBe(landing + 10 * SOL);
  });

  it("VN-EXT-031: before landing there is no rover; before the first waypoint it stands at the first", () => {
    const s = createRoverState();
    expect(roverAt(tr, landing - 1, s).index).toBe(-1);
    expect(drivenText(tr, s)).toBe("Not landed yet at this time.");
    roverAt(tr, landing + 2 * SOL, s);
    expect(s).toMatchObject({ index: 0, lat: -4.5, lon: 137.4, distM: 0, sol: 2 });
  });

  it("VN-EXT-031: between dated waypoints the rover and its distance are interpolated", () => {
    const s = roverAt(tr, landing + 15 * SOL, createRoverState());
    expect(s.index).toBe(1);
    expect(s.lat).toBeCloseTo(-4.7, 12);
    expect(s.lon).toBeCloseTo(137.4, 12);
    expect(s.distM).toBeCloseTo(2000, 9);
    expect(drivenText(tr, s)).toBe("2.00 km by sol 15.");
  });

  it("VN-EXT-031: after the last published waypoint it stays there, and the panel says so", () => {
    const s = roverAt(tr, landing + 30.5 * SOL, createRoverState());
    expect(s).toMatchObject({ index: 2, lat: -4.8, distM: 3000, beyond: true, sol: 30 });
    expect(drivenText(tr, s)).toBe("3.00 km by sol 20, the latest published waypoint (sol 30 at the time shown).");
    expect(distanceText(420.4)).toBe("420 m");
  });

  it("VN-EXT-031: a waypoint dated within its sol (Sojourner's image times, T-193) names the whole sol", () => {
    const t = readTraverse(
      file([
        [5, -4.5, 137.4, 0],
        [20.6123, -4.8, 137.3, 80],
      ]),
    );
    const s = roverAt(t, landing + 30.5 * SOL, createRoverState());
    expect(drivenText(t, s)).toBe("80 m by sol 20, the latest published waypoint (sol 30 at the time shown).");
  });

  it("VN-EXT-031: a mission that counts the landing sol as sol 1 (MER) dates its waypoints from that", () => {
    const mer = readTraverse({
      ...file([
        [1, -14.5, 175.4, 0],
        [11, -14.6, 175.5, 100],
      ]),
      landingSol: 1,
    });
    expect(mer.t[0]).toBe(landing);
    expect(mer.t[1]).toBe(landing + 10 * SOL);
    const s = roverAt(mer, landing + 5.5 * SOL, createRoverState());
    expect(s.sol).toBe(6);
    expect(s.distM).toBeCloseTo(55, 9);
    expect(roverAt(tr, landing + 5.5 * SOL, createRoverState()).sol).toBe(5); // MSL: landing sol is sol 0
  });

  it("VN-EXT-031: an Apollo LRV counts hours after landing, and a stop's arrival and departure hold it in place", () => {
    const lrv0 = [
      [0, 20.19, 30.77, 0],
      [8.8, 20.19, 30.77, 0], // departs the LM
      [9.0, 20.15, 30.78, 1258], // arrives at station 1
      [9.6, 20.15, 30.78, 1258], // departs station 1
    ];
    const lrv = readTraverse({
      ...file(lrv0),
      unit: "hour",
      solSeconds: 3600,
    });
    expect(lrv.unit).toBe("hour");
    expect(lrv.t[2]).toBe(landing + 9 * 3600);
    const s = roverAt(lrv, landing + 9.3 * 3600, createRoverState());
    expect(s).toMatchObject({ index: 2, lat: 20.15, distM: 1258, beyond: false });
    expect(s.sol).toBeCloseTo(9.3, 9); // hours are not floored like sols
    expect(drivenText(lrv, s)).toBe("1.26 km by 9.3 h after landing.");
    roverAt(lrv, landing + 8.9 * 3600, s);
    expect(s.distM).toBeCloseTo(629, 9);
    roverAt(lrv, landing + 40 * 3600, s);
    expect(drivenText(lrv, s)).toBe("1.26 km in all; its last published stop ended 9.6 h after landing.");
    expect(precisionNote(lrv)).toMatch(/arrival and departure/);
    // a file may say how far its positions can be trusted (T-174: the LRV navigation readouts)
    expect(
      precisionNote(readTraverse({ ...file(lrv0), unit: "hour", precision: "readouts, a few hundred metres." })),
    ).toBe("readouts, a few hundred metres.");
    expect(precisionNote(tr)).toMatch(/half a sol/);
    expect(tr.unit).toBe("sol"); // absent means sols
    expect(() =>
      readTraverse({
        ...file([
          [0, 0, 0, 0],
          [1, 0, 0, 1],
        ]),
        unit: "week" as never,
      }),
    ).toThrow(/bad unit/);
  });

  it("VN-EXT-031: a Lunokhod counts Earth days after landing, floored like sols (T-177)", () => {
    const day = readTraverse({
      ...file([
        [0.5, 26.0, 30.41, 0],
        [9.5, 25.97, 30.44, 1299],
        [23.5, 25.97, 30.44, 1299], // the lunar night, parked
      ]),
      unit: "day",
      solSeconds: 86400,
    });
    expect(day.unit).toBe("day");
    expect(day.t[1]).toBe(landing + 9.5 * 86400);
    const s = roverAt(day, landing + 5.2 * 86400, createRoverState());
    expect(s.sol).toBe(5);
    expect(s.distM).toBeCloseTo((4.7 / 9) * 1299, 6);
    expect(drivenText(day, s)).toBe("678 m by day 5 after landing.");
    roverAt(day, landing + 40 * 86400, s);
    expect(drivenText(day, s)).toBe("1.30 km in all; its last published place is dated day 23 after landing.");
    expect(precisionNote(day)).toMatch(/calendar day/);
  });

  it("VN-EXT-031: malformed files are refused", () => {
    expect(() => readTraverse(file([[1, 0, 0, 0]]))).toThrow(/fewer than 2/);
    expect(() =>
      readTraverse(
        file([
          [1, 0, 0, 10],
          [2, 0, 0, 5],
        ]),
      ),
    ).toThrow(/goes back/);
    expect(() =>
      readTraverse(
        file([
          [1, 95, 0, 0],
          [2, 0, 0, 5],
        ]),
      ),
    ).toThrow(/bad point 0/);
  });

  it("VN-EXT-031: body-fixed unit vectors (x to longitude 0, z to the north pole)", () => {
    const u = new Float64Array(3);
    bodyFixedUnit(0, 90, u);
    expect([u[0], u[1], u[2]].map((v) => Number(v!.toFixed(12)))).toEqual([0, 1, 0]);
    bodyFixedUnit(90, 0, u);
    expect(u[2]).toBeCloseTo(1, 12);
  });

  it("VN-EXT-031, VN-DOC-002: each traverse site has its built file, starting near its landing point", () => {
    for (const id of TRAVERSE_SITES) {
      const url = new URL(`../../public/traverse/${id}.json`, import.meta.url);
      expect(existsSync(url), String(id)).toBe(true);
      const t = readTraverse(JSON.parse(readFileSync(url, "utf8")) as TraverseFile);
      const site = LANDINGS.find((s) => s.id === id)!;
      expect(t.name).toBe(site.name);
      expect(Math.abs(t.lat[0]! - site.lat)).toBeLessThan(0.01);
      expect(Math.abs(t.lon[0]! - site.lon)).toBeLessThan(0.01);
      // each has driven more than 50 m (Sojourner, between its images: 80 m; Zhurong's published first 60 sols:
      // 451 m; the others several km)
      expect(t.dist[t.dist.length - 1]).toBeGreaterThan(50);
    }
  });
});
