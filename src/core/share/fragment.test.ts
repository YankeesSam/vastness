import { describe, expect, it } from "vitest";
import { MAX_DISTANCE_KM } from "../camera/orbit";
import { PLANET_COVERAGE } from "../time/clock";
import { DEFAULT_LIGHT_FROM } from "../lighttime";
import { parseUtc } from "../time/scales";
import { decodeFragment, encodeFragment, FRAGMENT_VERSION, type ViewFragment } from "./fragment";

const known = (id: number) => [10, 399, 499, -31, -100025544].includes(id);
const DEG = Math.PI / 180;

const view: ViewFragment = {
  t: parseUtc("2026-01-01T12:34:56.789Z"),
  rate: 86400,
  paused: true,
  selection: -31,
  cam: { target: 399, distanceKm: 1.2e6, azimuth: 30 * DEG, elevation: -25 * DEG },
  layers: {
    bodies: true,
    textures: false,
    labels: false,
    markers: true,
    orbits: true,
    trails: false,
    callouts: false,
    stars: true,
    spaceweather: false,
    comets: false,
    dwarfs: false,
    asteroids: false,
    moons: false,
    names: false,
    topography: false,
    smallbodies: false,
    dsn: false,
    hazard: false,
    heliosphere: false,
    exoplanets: false,
    milkyway: false,
    gravity: false,
    lighttime: false,
    lightsphere: false,
    constellations: false,
    transitzone: false,
    meteors: false,
    habitable: false,
    wobble: false,
    uncertainty: false,
    beyond: false,
    currentsheet: false,
    dust: false,
    ism: false,
  },
};

describe("view fragment", () => {
  it("VN-UI-002: encodes the view compactly and readably, version first", () => {
    const s = encodeFragment(view);
    expect(s).toBe("v=1&t=2026-01-01T12:34:56.789Z&r=86400&p=1&s=-31&c=399,1200000,30,-25&l=bmos");
    expect(s.length).toBeLessThan(120);
    expect(FRAGMENT_VERSION).toBe(1);
  });

  it("VN-UI-002: round-trips time to the millisecond and the camera to 1e-6 relative", () => {
    const odd: ViewFragment = {
      ...view,
      t: parseUtc("1977-09-05T12:56:00.123Z") + 0.0004,
      rate: -3600,
      paused: false,
      selection: null,
      cam: { target: -100025544, distanceKm: 123.456789e3, azimuth: 1.234567, elevation: 0.5 },
    };
    const back = decodeFragment(encodeFragment(odd), known);
    expect(Math.abs(back.t! - odd.t)).toBeLessThan(1e-3);
    expect(back.rate).toBe(-3600);
    expect(back.paused).toBe(false);
    expect(back.selection).toBeNull();
    expect(back.cam!.target).toBe(-100025544);
    expect(back.cam!.distanceKm / odd.cam!.distanceKm - 1).toBeLessThan(1e-6);
    expect(Math.abs(back.cam!.azimuth - 1.234567)).toBeLessThan(1e-6);
    expect(back.layers).toEqual(view.layers);
  });

  it("VN-UI-002: a leading # and URI escapes are accepted", () => {
    expect(decodeFragment(`#${encodeFragment(view)}`, known).selection).toBe(-31);
    expect(decodeFragment("#v=1&t=2026-01-01T00%3A00%3A00Z", known).t).toBe(parseUtc("2026-01-01T00:00:00Z"));
  });

  it("VN-UI-002: every field is validated on its own; bad ones are dropped, good ones kept", () => {
    const d = decodeFragment("v=1&t=2026-02-30T00:00:00Z&r=1e99&p=yes&s=12345&c=399,-5,0,0&l=bq&extra=1", known);
    expect(d).toEqual({
      layers: {
        bodies: true,
        textures: false,
        labels: false,
        markers: false,
        orbits: false,
        trails: false,
        callouts: false,
        stars: false,
        spaceweather: false,
        comets: false,
        dwarfs: false,
        asteroids: false,
        moons: false,
        names: false,
        topography: false,
        smallbodies: false,
        dsn: false,
        hazard: false,
        heliosphere: false,
        exoplanets: false,
        milkyway: false,
        gravity: false,
        lighttime: false,
        lightsphere: true, // q (T-223)
        constellations: false,
        transitzone: false,
        meteors: false,
        habitable: false,
        wobble: false,
        uncertainty: false,
        beyond: false,
        currentsheet: false,
        dust: false,
        ism: false,
      },
    });
    expect(decodeFragment("v=1&s=499&c=999,1e6,0,0", known)).toEqual({ selection: 499 });
    expect(decodeFragment(`v=1&c=399,${MAX_DISTANCE_KM * 10},0,0`, known)).toEqual({});
    expect(decodeFragment("v=1&c=399,1e6,0,95", known).cam!.elevation).toBeCloseTo(89 * DEG, 12); // clamped
    expect(decodeFragment("v=1&t=1850-01-01T00:00:00Z", known)).toEqual({}); // outside the planets' coverage
    expect(decodeFragment("v=1&l=", known).layers).toEqual({
      bodies: false,
      textures: false,
      labels: false,
      markers: false,
      orbits: false,
      trails: false,
      callouts: false,
      stars: false,
      spaceweather: false,
      comets: false,
      dwarfs: false,
      asteroids: false,
      moons: false,
      names: false,
      topography: false,
      smallbodies: false,
      dsn: false,
      hazard: false,
      heliosphere: false,
      exoplanets: false,
      milkyway: false,
      gravity: false,
      lighttime: false,
      lightsphere: false,
      constellations: false,
      transitzone: false,
      meteors: false,
      habitable: false,
      wobble: false,
      uncertainty: false,
      beyond: false,
      currentsheet: false,
      dust: false,
      ism: false,
    });
  });

  it("VN-UI-002: a link with every layer on keeps them all (more than ten letters)", () => {
    const all = Object.fromEntries(Object.keys(view.layers).map((k) => [k, true])) as typeof view.layers;
    expect(Object.keys(all).length).toBeGreaterThan(10);
    expect(decodeFragment(encodeFragment({ ...view, layers: all }), known).layers).toEqual(all);
  });

  it("VN-SCN-021: the meteor streams layer is M (upper case); links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, meteors: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-zA-Z]*M/);
    expect(decodeFragment(text, known).layers!.meteors).toBe(true);
    expect(decodeFragment(text, known).layers!.markers).toBe(true);
    expect(decodeFragment("v=1&l=bmowa", known).layers!.meteors).toBe(false);
  });

  it("VN-SCN-022: the habitable zone layer is H; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, habitable: true } });
    expect(text).toMatch(/&l=[a-zA-Z]*H/);
    expect(decodeFragment(text, known).layers!.habitable).toBe(true);
    expect(decodeFragment("v=1&l=bmowaM", known).layers!.habitable).toBe(false);
  });

  it("VN-SCN-024: the Sun's wobble layer is W; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, wobble: true } });
    expect(text).toMatch(/&l=[a-zA-Z]*W/);
    expect(decodeFragment(text, known).layers!.wobble).toBe(true);
    expect(decodeFragment("v=1&l=bmowaMH", known).layers!.wobble).toBe(false);
  });

  it("VN-SCN-026: the orbit uncertainty layer is U; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, uncertainty: true } });
    expect(text).toMatch(/&l=[a-zA-Z]*U/);
    expect(decodeFragment(text, known).layers!.uncertainty).toBe(true);
    expect(decodeFragment("v=1&l=bmowaMHW", known).layers!.uncertainty).toBe(false);
  });

  it("VN-SCN-028: the layer beyond the solar system is B; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, beyond: true } });
    expect(text).toMatch(/&l=[a-zA-Z]*B/);
    expect(decodeFragment(text, known).layers!.beyond).toBe(true);
    expect(decodeFragment("v=1&l=bmowaMHWU", known).layers!.beyond).toBe(false);
  });

  it("VN-SCN-030..032: the current sheet is C, dust D and the interstellar medium I, off in older links", () => {
    for (const [layer, letter] of [
      ["currentsheet", "C"],
      ["dust", "D"],
      ["ism", "I"],
    ] as const) {
      const text = encodeFragment({ ...view, layers: { ...view.layers, [layer]: true } });
      expect(text).toMatch(new RegExp(`&l=[a-zA-Z]*${letter}`));
      expect(decodeFragment(text, known).layers![layer]).toBe(true);
      expect(decodeFragment("v=1&l=bmowaMHWUB", known).layers![layer]).toBe(false);
    }
  });

  it("VN-SCN-033: z=0 is the Galaxy's frame, which does not turn", () => {
    const text = encodeFragment({ ...view, pathFrame: { centre: 0, rotating: false } });
    expect(text).toContain("&z=0");
    expect(decodeFragment(text, known).pathFrame).toEqual({ centre: 0, rotating: false });
    expect(decodeFragment("v=1&z=0r", known).pathFrame).toEqual({ centre: 0, rotating: false });
  });

  it("VN-EXT-012: the Deep Space Network layer is r; links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, dsn: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-z]*r/);
    expect(decodeFragment(text, known).layers!.dsn).toBe(true);
    expect(decodeFragment("v=1&l=bmowa", known).layers!.dsn).toBe(false);
  });

  it("VN-EXT-014: the exoplanet hosts layer is x; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, exoplanets: true } });
    expect(text).toMatch(/l=[a-z]*x/);
    expect(decodeFragment(text, known).layers!.exoplanets).toBe(true);
    expect(decodeFragment("v=1&l=bmowar", known).layers!.exoplanets).toBe(false);
  });

  it("VN-SCN-007: the Milky Way layer is y; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, milkyway: true } });
    expect(text).toMatch(/&l=[a-z]*y/);
    expect(decodeFragment(text, known).layers!.milkyway).toBe(true);
    expect(decodeFragment("v=1&l=bmowar", known).layers!.milkyway).toBe(false);
  });

  it("VN-SCN-012, VN-SCN-013: the light-time layer is j and the light sphere q; links made before them open with them off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, lighttime: true, lightsphere: true } });
    expect(text).toMatch(/&l=[a-z]*j[a-z]*q/);
    const back = decodeFragment(text, known).layers!;
    expect([back.lighttime, back.lightsphere]).toEqual([true, true]);
    expect(decodeFragment("v=1&l=bmowar", known).layers!.lightsphere).toBe(false);
  });

  it("VN-SCN-013: the light sphere's date is y=YYYY-MM-DD, left out at the default; bad dates are dropped", () => {
    expect(encodeFragment({ ...view, lightFrom: DEFAULT_LIGHT_FROM })).not.toContain("y=");
    const text = encodeFragment({ ...view, lightFrom: parseUtc("1986-05-04T00:00:00Z") });
    expect(text).toContain("&y=1986-05-04");
    expect(decodeFragment(text, known).lightFrom).toBe(parseUtc("1986-05-04T00:00:00Z"));
    for (const bad of ["1986-5-4", "0999-12-31", "1986-13-01", "x"])
      expect(decodeFragment(`v=1&y=${bad}`, known).lightFrom).toBeUndefined();
  });

  it("VN-SCN-014, VN-SCN-015: the paths' centre is z=<id>, r when turning, left out when none; others are dropped", () => {
    expect(encodeFragment({ ...view, pathFrame: { centre: null, rotating: false } })).not.toContain("z=");
    const text = encodeFragment({ ...view, pathFrame: { centre: 399, rotating: false } });
    expect(text).toContain("&z=399");
    expect(decodeFragment(text, known).pathFrame).toEqual({ centre: 399, rotating: false });
    const turning = encodeFragment({ ...view, pathFrame: { centre: 301, rotating: true } });
    expect(turning).toContain("&z=301r");
    expect(decodeFragment(turning, known).pathFrame).toEqual({ centre: 301, rotating: true });
    for (const bad of ["10", "-170", "399x", "r", "3990"])
      expect(decodeFragment(`v=1&z=${bad}`, known).pathFrame).toBeUndefined();
    expect(decodeFragment("v=1&l=bmo", known).pathFrame).toBeUndefined();
  });

  it("VN-EXT-025: the heliosphere layer is e; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, heliosphere: true } });
    expect(text).toMatch(/&l=[a-z]*e/);
    expect(decodeFragment(text, known).layers!.heliosphere).toBe(true);
    expect(decodeFragment("v=1&l=bmowar", known).layers!.heliosphere).toBe(false);
  });

  it("VN-EXT-019: the impact hazard layer is i; links made before it open with it off", () => {
    const text = encodeFragment({ ...view, layers: { ...view.layers, hazard: true } });
    expect(text).toMatch(/&l=[a-z]*i/);
    expect(decodeFragment(text, known).layers!.hazard).toBe(true);
    expect(decodeFragment("v=1&l=bmowar", known).layers!.hazard).toBe(false);
  });

  it("T-185 (VN-EXT-024): the asteroids layer is v; links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, asteroids: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-z]*v/);
    expect(decodeFragment(text, known).layers!.asteroids).toBe(true);
    expect(decodeFragment("v=1&l=bmowkf", known).layers!.asteroids).toBe(false);
  });

  it("VN-SCN-008: the dwarf planets layer is f; links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, dwarfs: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-z]*f/);
    expect(decodeFragment(text, known).layers!.dwarfs).toBe(true);
    expect(decodeFragment("v=1&l=bmowk", known).layers!.dwarfs).toBe(false);
  });

  it("VN-EXT-015: the comets layer is k; links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, comets: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-z]*k/);
    expect(decodeFragment(text, known).layers!.comets).toBe(true);
    expect(decodeFragment("v=1&l=bmow", known).layers!.comets).toBe(false);
  });

  it("VN-EXT-005: the space weather layer is w; links made before it open with it off", () => {
    const on = { ...view, layers: { ...view.layers, spaceweather: true } };
    const text = encodeFragment(on);
    expect(text).toMatch(/&l=[a-z]*w/);
    expect(decodeFragment(text, known).layers!.spaceweather).toBe(true);
    expect(decodeFragment("v=1&l=bmo", known).layers!.spaceweather).toBe(false);
  });

  it("VN-UI-002: an unknown version, a missing version or junk gives nothing", () => {
    expect(decodeFragment("v=2&t=2026-01-01T00:00:00Z", known)).toEqual({});
    expect(decodeFragment("t=2026-01-01T00:00:00Z", known)).toEqual({});
    expect(decodeFragment("", known)).toEqual({});
    expect(decodeFragment("#%E0%A4%A", known)).toEqual({});
    expect(decodeFragment("x".repeat(5000), known)).toEqual({});
  });

  it("VN-UI-002: the time stays inside the planets' coverage at both ends", () => {
    const end = decodeFragment(encodeFragment({ ...view, t: PLANET_COVERAGE.end }), known).t!;
    expect(Math.abs(end - PLANET_COVERAGE.end)).toBeLessThan(1e-3);
  });

  it("VN-SCL-002: exaggerated scale is x=e; true scale leaves the field out, and old links open in true scale", () => {
    const s = encodeFragment({ ...view, scale: "exaggerated" });
    expect(s.endsWith("&x=e")).toBe(true);
    expect(decodeFragment(s, known).scale).toBe("exaggerated");
    expect(encodeFragment({ ...view, scale: "true" })).toBe(encodeFragment(view));
    expect(decodeFragment(encodeFragment(view), known).scale).toBeUndefined();
    expect(decodeFragment("v=1&x=t", known).scale).toBe("true");
    expect(decodeFragment("v=1&x=huge", known).scale).toBeUndefined();
  });
});
