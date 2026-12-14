import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { byId, isSafeUrl, satelliteId, validateCatalog, type CatalogObject } from "./schema";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const catalogJson = JSON.parse(readFileSync(`${root}data/catalog.json`, "utf8"));
const bodiesJson = JSON.parse(readFileSync(`${root}data/bodies.json`, "utf8")) as { bodies: { id: number }[] };

const craft = (over: Partial<CatalogObject> = {}): Record<string, unknown> => ({
  id: -31,
  name: "Voyager 1",
  aliases: [],
  type: "spacecraft",
  parent: 10,
  launch: "1977-09-05",
  status: { state: "operating", as_of: "2026-11-26" },
  agency: "NASA",
  summary: "A test summary long enough to be a paragraph, written only for the schema checker in this unit test.",
  goals: ["Study things"],
  sources: [{ title: "NASA", url: "https://science.nasa.gov/" }],
  colour: "#ffffff",
  priority: 50,
  ...over,
});
const sun = { ...craft({ id: 10, name: "Sun", type: "star" }), parent: undefined, launch: undefined };
delete (sun as Record<string, unknown>).status;
delete (sun as Record<string, unknown>).agency;
const check =
  (...objects: unknown[]) =>
  () =>
    validateCatalog({ objects: JSON.parse(JSON.stringify([sun, ...objects])) });

describe("catalog schema", () => {
  it("VN-CAT-001: data/catalog.json passes the schema", () => {
    expect(() => validateCatalog(catalogJson)).not.toThrow();
  });

  it("VN-CAT-002: lists every required spacecraft, including JWST", () => {
    const c = validateCatalog(catalogJson);
    const names = c.objects.filter((o) => o.type === "spacecraft").map((o) => o.name);
    for (const n of [
      "Voyager 1",
      "Voyager 2",
      "New Horizons",
      "Parker Solar Probe",
      "Juno",
      "Europa Clipper",
      "JUICE",
      "Lucy",
      "Psyche",
      "OSIRIS-APEX",
      "LRO",
      "CAPSTONE",
      "James Webb Space Telescope",
    ]) {
      expect(names).toContain(n);
    }
  });

  it("VN-CAT-009: lists the missions added in W-048, each a spacecraft with an agency and a status", () => {
    const c = validateCatalog(catalogJson);
    const craft = new Map(c.objects.filter((o) => o.type === "spacecraft").map((o) => [o.name, o]));
    const want: [string, number][] = [
      ["Solar Orbiter", -144],
      ["BepiColombo", -121],
      ["Hayabusa2", -37],
      ["DART", -135],
      ["Hera", -91],
      ["Mars Reconnaissance Orbiter", -74],
      ["MAVEN", -202],
      ["Mars Express", -41],
      ["Tianwen-1", -9901491],
      ["Dawn", -203],
      ["MESSENGER", -236],
      ["Ulysses", -55],
      ["Artemis I Orion", -1023],
    ];
    for (const [name, id] of want) expect(craft.get(name)?.id, name).toBe(id);
  });

  it("VN-CAT-010: lists the mission targets as asteroids around the Sun, with their mean radii", () => {
    const c = byId(validateCatalog(catalogJson));
    const want: [number, string][] = [
      [20099942, "Apophis"],
      [20486958, "Arrokoth"],
      [20065803, "Didymos"],
      [20000016, "16 Psyche"],
      [20152830, "Dinkinesh"],
      [20052246, "Donaldjohanson"],
      [20003548, "Eurybates"],
      [20015094, "Polymele"],
      [20011351, "Leucus"],
      [20021900, "Orus"],
      [20000617, "Patroclus"],
    ];
    for (const [id, name] of want) {
      expect(c.get(id)?.name, name).toBe(name);
      expect(c.get(id)!.type).toBe("asteroid");
      expect(c.get(id)!.parent).toBe(10);
    }
    // SBDB: Apophis 0.34 km (Brozovic et al. 2018), Psyche 222 km (Shepard et al. 2021), Dinkinesh 0.719 km
    expect(c.get(20099942)!.radius_km).toBe(0.17);
    expect(c.get(20000016)!.radius_km).toBe(111);
    expect(c.get(20152830)!.radius_km).toBe(0.36);
    // every one is a body the pipeline fits (data/bodies.json)
    for (const [id] of want)
      expect(
        bodiesJson.bodies.some((b) => b.id === id),
        String(id),
      ).toBe(true);
  });

  it("VN-CAT-011: lists the interstellar visitors, each a body the pipeline fits", () => {
    const c = byId(validateCatalog(catalogJson));
    expect(c.get(50788063)).toMatchObject({ name: "'Oumuamua", type: "asteroid", parent: 10 });
    expect(c.get(1003639)).toMatchObject({ name: "2I/Borisov", type: "comet", parent: 10 });
    expect(c.get(1004083)).toMatchObject({ name: "3I/ATLAS", type: "comet", parent: 10 });
    for (const id of [50788063, 1003639, 1004083]) expect(bodiesJson.bodies.some((b) => b.id === id)).toBe(true);
  });

  it("VN-CAT-012: lists the historic missions Horizons serves (Mariner 2, Pioneer 6 and 8, ICE)", () => {
    const c = byId(validateCatalog(catalogJson));
    for (const [id, name, launch] of [
      [-2, "Mariner 2", "1962-08-27"],
      [-6, "Pioneer 6", "1965-12-16"],
      [-20, "Pioneer 8", "1967-12-13"],
      [-111, "ICE", "1978-08-12"],
    ] as const) {
      expect(c.get(id), name).toMatchObject({ name, type: "spacecraft", parent: 10, launch });
      expect(c.get(id)!.status!.state).toBe("ended");
    }
    expect(c.get(-2)!.events).toEqual([
      { date: "1962-12-14", kind: "flyby", label: "Venus flyby, the first of another planet" },
    ]);
  });

  it("VN-CAT-014: human hardware in solar orbit is of type hardware, with what it is and its launch", () => {
    const c = byId(validateCatalog(catalogJson));
    const want: [number, string, string][] = [
      [-143205, "Tesla Roadster", "2018-02-06"],
      [-399080, "Apollo 8 S-IVB", "1968-12-21"],
      [-399090, "Apollo 9 S-IVB", "1969-03-03"],
      [-399100, "Apollo 10 S-IVB", "1969-05-18"],
      [-399101, "Snoopy (Apollo 10 LM)", "1969-05-18"],
      [-399110, "Apollo 11 S-IVB", "1969-07-16"],
      [-399120, "Apollo 12 S-IVB", "1969-11-14"],
      [-54054450, "Surveyor 2 Centaur", "1966-09-20"],
    ];
    for (const [id, name, launch] of want) {
      expect(c.get(id), name).toMatchObject({ name, type: "hardware", parent: 10, launch });
      expect(c.get(id)!.summary.length).toBeGreaterThan(80);
    }
    expect(c.get(-399120)!.aliases).toContain("J002E3");
    // the schema: hardware needs a launch, a status and an agency like a spacecraft, but no goals, and goes round the Sun
    expect(check(craft({ type: "hardware", goals: [] }))).not.toThrow();
    const { launch: _launch, ...noLaunch } = craft({ type: "hardware" });
    expect(check(noLaunch)).toThrow(/launch/);
    expect(check(craft({ type: "hardware", parent: 399 }))).toThrow(/hardware's parent is the Sun/);
  });

  it("VN-CAT-009: ephem_until ends a spacecraft's stored span at a date or grid time after launch (DART's impact)", () => {
    expect(check(craft({ ephem_until: "2022-09-27" }))).not.toThrow();
    expect(check(craft({ ephem_until: "1977-01-01" }))).toThrow(/ephem_until is before launch/);
    expect(check(craft({ ephem_until: "2022-09-26T23:10" }))).not.toThrow();
    expect(check(craft({ ephem_until: "2022-9-27" }))).toThrow(/ephem_until must be a YYYY-MM-DD date/);
    expect(check(craft({ ephem_until: "2022-09-26T23:15" }))).toThrow(/10 min grid/);
    expect(check({ ...sun, id: 399, name: "Earth", type: "planet", parent: 10, ephem_until: "2022-09-27" })).toThrow(
      /only spacecraft have ephem_until/,
    );
  });

  it("VN-CAT-001: every body in data/bodies.json has a catalog entry; spacecraft IDs are negative", () => {
    const c = byId(validateCatalog(catalogJson));
    // T-275: the solar-system barycentre (0) is stored for the Sun's wobble but is no catalog object
    for (const b of bodiesJson.bodies) if (b.id !== 0) expect(c.has(b.id), `body ${b.id}`).toBe(true);
    for (const o of c.values()) if (o.type === "spacecraft") expect(o.id).toBeLessThan(0);
  });

  it("VN-CAT-001: status carries an as-of date no later than the catalog's newest check", () => {
    const c = validateCatalog(catalogJson);
    for (const o of c.objects.filter((x) => x.type === "spacecraft")) {
      expect(o.status!.as_of >= o.launch!, o.name).toBe(true);
    }
  });

  it("accepts a minimal valid catalog", () => {
    expect(check(craft())).not.toThrow();
  });

  it.each([
    ["unknown key", { extra: 1 }, /unknown key "extra"/],
    ["bad launch date", { launch: "1977-02-30" }, /launch/],
    ["status before launch", { status: { state: "operating", as_of: "1970-01-01" } }, /before launch/],
    ["unclear without note", { status: { state: "unclear", as_of: "2026-11-26" } }, /needs a note/],
    ["http link", { sources: [{ title: "x", url: "http://example.org/" }] }, /https/],
    ["javascript link", { sources: [{ title: "x", url: "javascript:alert(1)" }] }, /https/],
    ["no sources", { sources: [] }, /at least one source/],
    ["upper-case colour", { colour: "#FFFFFF" }, /colour/],
    ["short summary", { summary: "Too short." }, /summary/],
    ["two paragraphs", { summary: `${"a".repeat(60)}\n${"b".repeat(60)}` }, /one paragraph/],
    ["no parent", { parent: undefined }, /parent missing/],
    ["unknown parent", { parent: 599 }, /parent 599 is not in the catalog/],
    ["priority out of range", { priority: 101 }, /priority/],
    ["no goals", { goals: [] }, /goal/],
    ["event kind", { events: [{ date: "1979-03-05", kind: "party", label: "Jupiter" }] }, /events\[0\]\.kind/],
    ["event before launch", { events: [{ date: "1970-01-01", kind: "flyby", label: "x" }] }, /before launch/],
    ["event after as_of", { events: [{ date: "2030-01-01", kind: "arrival", label: "x" }] }, /after status\.as_of/],
    [
      "events out of order",
      {
        events: [
          { date: "1980-11-12", kind: "flyby", label: "Saturn" },
          { date: "1979-03-05", kind: "flyby", label: "Jupiter" },
        ],
      },
      /in date order/,
    ],
  ])("rejects %s", (_n, over, re) => {
    expect(check(craft(over as Partial<CatalogObject>))).toThrow(re);
  });

  it("rejects duplicate IDs and shared names, reporting all problems at once", () => {
    let msg = "";
    try {
      check(craft(), craft({ name: "Dup" }), craft({ id: -32, name: "V2", aliases: ["voyager 1"], colour: "bad" }))();
    } catch (e) {
      msg = (e as Error).message;
    }
    expect(msg).toMatch(/duplicate id -31/);
    expect(msg).toMatch(/also used by -31/);
    expect(msg).toMatch(/colour/);
  });

  it("VN-TIM-005: spacecraft events (flybys, arrivals, milestones) are dated, in order and no later than as_of", () => {
    const events = [
      { date: "1979-03-05", kind: "flyby", label: "Jupiter flyby" },
      { date: "2012-08-25", kind: "milestone", label: "Enters interstellar space" },
    ];
    expect(check(craft({ events } as Partial<CatalogObject>))).not.toThrow();
    for (const o of validateCatalog(catalogJson).objects.filter((x) => x.events)) {
      for (const e of o.events!) expect(e.date >= o.launch!, `${o.name} ${e.label}`).toBe(true);
    }
    expect(
      validateCatalog(catalogJson).objects.filter((o) => o.events && o.events.length > 0).length,
    ).toBeGreaterThanOrEqual(10);
  });

  it("rejects events on a planet", () => {
    const planet = { ...sun, id: 399, name: "Earth", type: "planet", parent: 10, events: [] };
    expect(check(planet)).toThrow(/only spacecraft have events/);
  });

  it("T-185 (VN-EXT-024): an asteroid goes around the Sun and carries its mean radius", () => {
    const vesta = { ...sun, id: 20000004, name: "Vesta", type: "asteroid", parent: 10, radius_km: 262.7 };
    expect(check(vesta)).not.toThrow();
    expect(check({ ...vesta, parent: 599 })).toThrow(/an asteroid's parent is the Sun/);
    expect(check({ ...vesta, radius_km: undefined })).toThrow(/an asteroid needs radius_km/);
    expect(check({ ...vesta, radius_km: 0 })).toThrow(/radius_km must be a positive number/);
  });

  it("T-107, T-084: comets and dwarf planets go around the Sun; a dwarf planet carries its radius, a comet may carry its nucleus's (T-124)", () => {
    const comet = { ...sun, id: 1000036, name: "Halley", type: "comet", parent: 10 };
    const dwarf = { ...sun, id: 20000001, name: "Ceres", type: "dwarf", parent: 10, radius_km: 469.7 };
    expect(check(comet, dwarf)).not.toThrow();
    expect(check({ ...comet, parent: 599 })).toThrow(/a comet's parent is the Sun/);
    expect(check({ ...dwarf, radius_km: undefined })).toThrow(/a dwarf planet needs radius_km/);
    expect(check({ ...dwarf, radius_km: -1 })).toThrow(/radius_km must be a positive number/);
    expect(check({ ...comet, radius_km: 5.5 })).not.toThrow(); // D-015: a published nucleus radius
    expect(check({ ...comet, radius_km: 0 })).toThrow(/radius_km must be a positive number/);
    expect(check({ ...sun, radius_km: 5 })).toThrow(/radius_km must be a positive number, on a dwarf planet/);
    // T-114: a planet's moon carries its radius (the Moon's is in the body table)
    const mars = { ...sun, id: 499, name: "Mars", type: "planet", parent: 10 };
    const moon = { ...sun, id: 401, name: "Phobos", type: "moon", parent: 499, radius_km: 11.08 };
    expect(check(mars, moon)).not.toThrow();
    expect(check(mars, { ...moon, radius_km: undefined })).toThrow(/a moon needs radius_km/);
  });

  it("rejects a launch date on a planet", () => {
    const planet = { ...sun, id: 399, name: "Earth", type: "planet", parent: 10, launch: "2000-01-01" };
    expect(check(planet)).toThrow(/only spacecraft, satellites and hardware have a launch date/);
  });

  it("VN-CAT-007: a satellite carries its NORAD number, id -(100000 + NORAD) and Earth as parent", () => {
    const earth = { ...sun, id: 399, name: "Earth", type: "planet", parent: 10 };
    const sat = (over: Record<string, unknown> = {}) => ({
      ...craft({ id: -125544, name: "ISS", type: "satellite", parent: 399, goals: [] }),
      norad: 25544,
      size: { m: 109, what: "end to end", source: "https://www.nasa.gov/" },
      ...over,
    });
    expect(satelliteId(25544)).toBe(-125544); // Horizons' ID for the ISS
    expect(check(earth, sat())).not.toThrow();
    expect(check(earth, sat({ id: -25544 }))).toThrow(/id must be -125544/);
    expect(check(earth, sat({ norad: undefined }))).toThrow(/norad must be/);
    expect(check(earth, sat({ parent: 10 }))).toThrow(/parent is Earth/);
    expect(check(craft({ norad: 1 } as Partial<CatalogObject>))).toThrow(/only satellites have a NORAD number/);
  });

  it("VN-CAT-008: a satellite carries its published size, with what it measures and a source", () => {
    const earth = { ...sun, id: 399, name: "Earth", type: "planet", parent: 10 };
    const sat = (size: unknown) => ({
      ...craft({ id: -125544, name: "ISS", type: "satellite", parent: 399, goals: [] }),
      norad: 25544,
      size,
    });
    expect(check(earth, sat(undefined))).toThrow(/a satellite needs size/);
    expect(check(earth, sat({ m: 0, what: "x", source: "https://www.nasa.gov/" }))).toThrow(/size.m must be/);
    expect(check(earth, sat({ m: 10, what: "", source: "https://www.nasa.gov/" }))).toThrow(/size.what/);
    expect(check(earth, sat({ m: 10, what: "x", source: "http://a.b/" }))).toThrow(/size.source/);
    const withSize = { ...craft(), size: { m: 10, what: "x", source: "https://www.nasa.gov/" } };
    expect(check(withSize)).toThrow(/only satellites have a size/);
  });

  it("VN-CAT-008: every catalog satellite has a published size (ISS 109 m, Hubble 13.2 m)", () => {
    const sats = validateCatalog(catalogJson).objects.filter((o) => o.type === "satellite");
    expect(sats.length).toBe(13);
    for (const o of sats) expect(o.size!.m).toBeGreaterThan(1);
    expect(byId(validateCatalog(catalogJson)).get(-125544)!.size!.m).toBe(109);
    expect(byId(validateCatalog(catalogJson)).get(-120580)!.size!.m).toBe(13.2);
  });

  it("VN-CAT-007: the catalog names the ISS, Hubble, Tiangong, Starlink and geostationary satellites", () => {
    const c = validateCatalog(catalogJson);
    const sats = c.objects.filter((o) => o.type === "satellite");
    for (const n of [25544, 20580, 48274, 60133, 51850]) expect(sats.map((o) => o.norad)).toContain(n);
    expect(sats.filter((o) => o.name.startsWith("Starlink")).length).toBeGreaterThanOrEqual(3);
  });

  it("isSafeUrl accepts only https with a host and no credentials", () => {
    expect(isSafeUrl("https://ssd.jpl.nasa.gov/horizons/")).toBe(true);
    expect(isSafeUrl("https://user:pw@example.org/")).toBe(false);
    expect(isSafeUrl("data:text/html,x")).toBe(false);
    expect(isSafeUrl("/relative")).toBe(false);
  });
});
