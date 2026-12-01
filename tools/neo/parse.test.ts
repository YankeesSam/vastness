import { describe, expect, it } from "vitest";
import { buildNeo, cadUrl, parseCad, parseSbdb, sbdbUrl, type NeoConfig } from "./parse.ts";

// Shapes as the CNEOS close-approach API (cad.api, version 1.5) and the SBDB API (sbdb.api, version 1.3) return them:
// every CAD value a string, in the order `fields` names; SBDB elements as { name, value, units } with string values.
const CAD = {
  signature: { source: "NASA/JPL SBDB Close Approach Data API", version: "1.5" },
  count: "3",
  fields: ["des", "orbit_id", "jd", "cd", "dist", "dist_min", "dist_max", "v_rel", "v_inf", "t_sigma_f", "h"],
  data: [
    [
      "2026 WB2",
      "4",
      "2461382.123456789",
      "2026-Dec-03 14:57",
      "0.0123",
      "0.0120",
      "0.0126",
      "7.81",
      "7.79",
      "< 00:01",
      "26.1",
    ],
    [
      "99942",
      "220",
      "2461371.500000000",
      "2026-Nov-22 00:00",
      "0.0400",
      "0.0399",
      "0.0401",
      "4.10",
      "4.05",
      "00:02",
      "19.09",
    ],
    [
      "2026 WB2",
      "4",
      "2461382.123456789",
      "2026-Dec-03 14:57",
      "0.0123",
      "0.0120",
      "0.0126",
      "7.81",
      "7.79",
      "< 00:01",
      "26.1",
    ],
  ],
};

const sbdb = (des: string, e: string, a: string) => ({
  signature: { source: "NASA/JPL Small-Body Database (SBDB) API", version: "1.3" },
  object: {
    des,
    fullname: `(${des})`,
    kind: "an",
    neo: true,
    pha: false,
    orbit_class: { code: "APO", name: "Apollo" },
  },
  orbit: {
    epoch: "2461200.5",
    equinox: "J2000",
    orbit_id: "4",
    elements: [
      { name: "e", value: e, units: null },
      { name: "a", value: a, units: "au" },
      { name: "q", value: "0.8", units: "au" },
      { name: "i", value: "3.3", units: "deg" },
      { name: "om", value: "204.4", units: "deg" },
      { name: "w", value: "126.6", units: "deg" },
      { name: "ma", value: "301.2", units: "deg" },
      { name: "tp", value: "2461300.1", units: "TDB" },
      { name: "per", value: "323.6", units: "d" },
      { name: "n", value: "1.1124", units: "deg/d" },
      { name: "ad", value: "1.1", units: "au" },
    ],
  },
});

const CONFIG: NeoConfig = { build_date: "2026-11-20", days: 60, dist_max_au: 0.05 };

describe("CNEOS close approaches (T-087)", () => {
  it("VN-EXT-002: asks CAD for approaches to Earth within 0.05 AU over the 60 days from the build date", () => {
    const u = new URL(cadUrl(CONFIG));
    expect(u.origin + u.pathname).toBe("https://ssd-api.jpl.nasa.gov/cad.api");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      "date-min": "2026-11-20",
      "date-max": "2027-01-19",
      "dist-max": "0.05",
      body: "Earth",
      sort: "date",
      fullname: "true",
    });
    expect(Object.fromEntries(new URL(sbdbUrl("2026 WB2")).searchParams)).toEqual({
      sstr: "2026 WB2",
      "full-prec": "true",
    });
  });

  it("VN-EXT-002: CAD rows by field name, numbers parsed, repeats dropped, in time order", () => {
    const rows = parseCad(CAD);
    expect(rows.map((r) => r.des)).toEqual(["99942", "2026 WB2"]);
    expect(rows[1]).toEqual({
      des: "2026 WB2",
      orbit_id: "4",
      jd_tdb: 2461382.123456789,
      time_tdb: "2026-12-03 14:57",
      dist_au: 0.0123,
      dist_min_au: 0.012,
      dist_max_au: 0.0126,
      v_rel_km_s: 7.81,
      v_inf_km_s: 7.79,
      t_sigma: "< 00:01",
      h: 26.1,
    });
    expect(parseCad({ signature: CAD.signature, count: "0" })).toEqual([]);
    expect(() => parseCad({ signature: CAD.signature, count: "1", fields: ["des"], data: [["x"]] })).toThrow(
      /no "orbit_id" field/,
    );
  });

  it("VN-EXT-002: SBDB orbit as heliocentric ecliptic J2000 elements with the epoch", () => {
    const o = parseSbdb(sbdb("2026 WB2", "0.27", "1.0"));
    expect(o).toEqual({
      fullname: "(2026 WB2)",
      neo: true,
      pha: false,
      orbit_class: "Apollo",
      orbit: {
        epoch_jd_tdb: 2461200.5,
        orbit_id: "4",
        e: 0.27,
        a_au: 1,
        q_au: 0.8,
        i_deg: 3.3,
        node_deg: 204.4,
        peri_deg: 126.6,
        ma_deg: 301.2,
        n_deg_d: 1.1124,
      },
    });
    expect(() => parseSbdb({ code: "200", message: "specified object was not found" })).toThrow(/not found/);
    expect(() =>
      parseSbdb({ ...sbdb("x", "0.1", "1"), orbit: { ...sbdb("x", "0.1", "1").orbit, equinox: "B1950" } }),
    ).toThrow(/J2000/);
  });

  it("VN-EXT-002, VN-GEN-010: the file names its source, window and retrieval, and is deterministic", () => {
    const rows = parseCad(CAD);
    const orbits = new Map(rows.map((r) => [r.des, parseSbdb(sbdb(r.des, "0.19", "0.92"))]));
    const f = buildNeo(rows, orbits, CONFIG, "2026-11-20");
    expect(f.window).toEqual({ start: "2026-11-20", end: "2027-01-19", days: 60, dist_max_au: 0.05, body: "Earth" });
    expect(f.retrieved).toBe("2026-11-20");
    expect(f.approaches).toHaveLength(2);
    expect(f.approaches[0]!.orbit.e).toBe(0.19);
    expect(f.approaches[0]!.fullname).toBe("(99942)");
    expect(f.credit).toMatch(/CNEOS/);
    expect(JSON.stringify(buildNeo(rows, orbits, CONFIG, "2026-11-20"))).toBe(JSON.stringify(f));
    expect(() => buildNeo(rows, new Map(), CONFIG, "2026-11-20")).toThrow(/no SBDB orbit for 99942/);
  });
});
