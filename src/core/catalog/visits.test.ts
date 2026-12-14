import { describe, expect, it } from "vitest";
import catalog from "../../../data/catalog.json";
import { LANDINGS } from "../landings";
import type { CatalogObject } from "./schema";
import { visits } from "./visits";

// T-210 (VN-INF-008): visits from the shipped catalogue and landing sites.

const OBJECTS = catalog.objects as unknown as CatalogObject[];
const body = (id: number) => OBJECTS.find((o) => o.id === id)!;
const of = (id: number) => visits(body(id), OBJECTS, LANDINGS);

describe("visits", () => {
  it("Saturn: Pioneer 11, the Voyagers by name, Cassini as its orbiter", () => {
    const v = of(699);
    expect(v.map((x) => [x.name, x.kind])).toEqual([
      ["Pioneer 11", "flyby"],
      ["Voyager 1", "flyby"],
      ["Voyager 2", "flyby"],
      ["Cassini", "orbit"],
    ]);
    expect(v[1]!.events).toEqual([{ date: "1980-11-12", label: "Saturn and Titan flyby" }]);
  });

  it("Titan: Voyager 1's flyby and Huygens' landing (Cassini's milestone), without matching other words", () => {
    const v = of(606);
    expect(v.map((x) => [x.name, x.kind])).toEqual([
      ["Voyager 1", "flyby"],
      ["Cassini", "landing"],
      ["Huygens", "landing"],
    ]);
  });

  it("the Moon: orbiters without a named event, JUICE's flyby, and the landing sites", () => {
    const v = of(301);
    const names = v.map((x) => x.name);
    expect(names).toContain("LRO");
    expect(names).toContain("CAPSTONE");
    expect(v.find((x) => x.name === "LRO")!.events[0]).toEqual({ date: "2009-06-23", label: "Lunar orbit insertion" });
    expect(v.find((x) => x.name === "JUICE")!.kind).toBe("flyby");
    expect(names).toContain("Apollo 11");
    expect(v.find((x) => x.name === "Apollo 11")!.kind).toBe("landing");
  });

  it("67P by its alias; Bennu; the Sun only through named events; oldest first", () => {
    expect(of(1000012).map((x) => x.name)).toEqual(["Rosetta", "Philae"]);
    expect(of(20101955).map((x) => [x.name, x.kind])).toEqual([
      ["OSIRIS-APEX", "orbit"],
      ["Nightingale", "landing"],
    ]);
    expect(of(10).map((x) => x.name)).toEqual(["Ulysses", "Parker Solar Probe"]); // T-238: Ulysses over the poles
    const dates = of(599).map((x) => x.date);
    expect(dates).toEqual([...dates].sort());
  });

  it("a body nothing visited has none", () => {
    expect(of(20136199)).toEqual([]); // Eris
  });
});
