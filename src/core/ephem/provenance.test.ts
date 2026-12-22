import { describe, expect, it } from "vitest";
import {
  chunkProvenance,
  horizonsQuery,
  readoutObjects,
  tdbDate,
  type ProvenanceFile,
  type RefreshFile,
} from "./provenance";
import provenance from "../../../public/ephem/provenance.json";
import refresh from "../../../public/ephem/refresh.json";

const file = provenance as unknown as ProvenanceFile;
const T2026 = 820_497_600; // 2026-01-01 12:00 TDB: 9497 days (9496.5 + 0.5 would be 0h) after J2000

describe("provenance (T-277)", () => {
  it("VN-INF-023: a read-out names the ephemerides it is made from, without the ones that cancel", () => {
    // Mars from the Sun: Mars alone; from Earth: Mars and Earth
    expect(readoutObjects(file, 499, T2026, "sun")).toEqual([499]);
    expect(readoutObjects(file, 499, T2026, "earth")).toEqual([499, 399]);
    // the Moon is stored about Earth: its distance from Earth does not use Earth's path, its distance from the Sun does
    expect(readoutObjects(file, 301, T2026, "earth")).toEqual([301]);
    expect(readoutObjects(file, 301, T2026, "sun")).toEqual([301, 399]);
    // LRO about the Moon about Earth
    expect(readoutObjects(file, -85, T2026, "earth")).toEqual([-85, 301]);
    // an object that has no ephemeris of its own hangs on the body named for it
    expect(readoutObjects(file, -125544, T2026, "sun", 399)).toEqual([-125544, 399]);
  });

  it("VN-INF-023: a craft's cruise is taken about the Sun, not about the planet it orbits later", () => {
    const y2000 = 0; // Cassini's cruise, stored heliocentric (T-113)
    expect(readoutObjects(file, -82, y2000, "sun")).toEqual([-82]);
    expect(horizonsQuery(file, file.objects["-82"]!, chunkProvenance(file.objects["-82"]!, y2000)!)).toContain(
      "CENTER='500@10'",
    );
    const y2010 = 10 * 365.25 * 86400;
    expect(readoutObjects(file, -82, y2010, "sun")).toEqual([-82, 699]);
  });

  it("VN-INF-023: the query as the pipeline sent it, and the stored file around a time", () => {
    const v1 = file.objects["-31"]!;
    const c = chunkProvenance(v1, T2026)!;
    expect(c.start).toBeLessThanOrEqual(T2026);
    expect(c.end).toBeGreaterThan(T2026);
    expect(c.km).toBeLessThanOrEqual(v1.tolerance_km);
    const q = horizonsQuery(file, v1, c);
    for (const p of ["COMMAND='-31'", "EPHEM_TYPE='VECTORS'", "REF_PLANE='ECLIPTIC'", "VEC_CORR='NONE'"])
      expect(q).toContain(p);
    expect(chunkProvenance(v1, -3e9)).toBeNull(); // before launch
  });

  it("tdbDate: J2000 is 2000-01-01, and midnight belongs to the day it starts", () => {
    expect(tdbDate(0)).toBe("2000-01-01");
    expect(tdbDate(3155716800)).toBe("2100-01-01");
  });

  it("VN-INF-023: the shipped refresh record names only objects of the shipped ephemeris", () => {
    for (const r of (refresh as RefreshFile).objects) expect(file.objects[String(r.id)]).toBeDefined();
  });
});
