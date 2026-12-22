import { describe, expect, it } from "vitest";
import { buildNeo, cadUrl, parseCad, parseSbdb, sbdbUrl, type NeoConfig } from "./parse.ts";
import {
  buildHazard,
  fireballUrl,
  parseFireballs,
  parseScout,
  parseScoutOrbit,
  parseSentry,
  scoutOrbitUrl,
  scoutUrl,
  sentryUrl,
} from "./hazard.ts";
import { parseUncertainty, uncertaintyUrl } from "./uncertainty.ts";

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

// Shapes as JPL's Sentry (sentry.api 2.0), Scout (scout.api 1.3) and Fireball (fireball.api 1.2) APIs return them:
// Sentry and Scout rows as objects of strings (some Scout numbers as integers), Fireball rows as arrays in `fields`
// order, null where not reported.
const SENTRY = {
  signature: { source: "NASA/JPL Sentry Data API", version: "2.0" },
  count: 3,
  data: [
    { des: "2011 TO", fullname: "(2011 TO)", h: "26.32", diameter: "0.018", ip: "2.952e-06", ps_cum: "-6.15",
      ps_max: "-6.15", ts_max: "0", n_imp: 1, range: "2064-2064", last_obs: "2013-01-12", last_obs_jd: "2456304.5",
      v_inf: "8.55", id: "bK11T00O" },
    { des: "29075", fullname: "29075 (1950 DA)", h: "17.9", diameter: "1.3", ip: "3.8e-04", ps_cum: "-0.98",
      ps_max: "-0.98", ts_max: null, n_imp: 1, range: "2880-2880", last_obs: "2021-03-02", last_obs_jd: "2459275.5",
      v_inf: "14.1", id: "a0029075" },
    { des: "2008 JL3", fullname: "(2008 JL3)", h: "25.3", diameter: "0.029", ip: "1.6e-04", ps_cum: "-2.34",
      ps_max: "-2.34", ts_max: "0", n_imp: 2, range: "2027-2122", last_obs: "2008-05-09", last_obs_jd: "2454595.5",
      v_inf: "NaN", id: "bK08J03L" },
  ],
}; // prettier-ignore

const scoutRow = (name: string, over: Record<string, unknown> = {}) => ({
  objectName: name, neoScore: 100, phaScore: 0, geocentricScore: 0, ieoScore: 0, neo1kmScore: 0, tisserandScore: 0,
  rating: 0, caDist: "7.7", vInf: "7.6", moid: "0.02", H: "25.7", Vmag: "19.3", nObs: 50, arc: "41.94",
  unc: "0.01", uncP1: "0.04", lastRun: "2026-12-03 21:48", tEphem: "2026-12-03 22:00", ra: "02:38", dec: "-11",
  elong: "136", rate: "19.8", rmsN: "0.71", ...over,
}); // prettier-ignore

const SCOUT = {
  signature: { source: "NASA/JPL Scout API", version: "1.3" },
  count: "2",
  data: [scoutRow("P21xYz", { caDist: null, vInf: null, rating: null }), scoutRow("6M14621")],
};

const SCOUT_ORBIT = {
  ...scoutRow("6M14621"),
  signature: SCOUT.signature,
  orbits: {
    count: 1,
    fields: ["idx", "epoch", "ec", "qr", "tp", "om", "w", "inc", "H", "dca", "tca", "moid", "vinf", "geoEcc", "impFlag"],
    data: [
      [0, "2461377.50000", "6.035108725339050e-01", "9.994392972954546e-01", "2461385.470739625",
        "2.324669490903528e+02", "2.069041128385500e+02", "1.927604470452850e+00", "2.566000000000000e+01",
        "1.988000000000000e-02", "2.461381896130000e+06", "1.987600000000000e-02", "7.585000000000000e+00",
        "1.000000000000000e+99", 0],
    ],
  },
}; // prettier-ignore

const FIREBALL = {
  signature: { source: "NASA/JPL Fireball Data API", version: "1.2" },
  count: "3",
  fields: ["date", "energy", "impact-e", "lat", "lat-dir", "lon", "lon-dir", "alt", "vel"],
  data: [
    ["2026-10-04 03:14:45", "5.4", "0.18", "41.8", "S", "173.1", "W", "26.9", "13.8"],
    ["2013-02-15 03:20:33", "3750", "440", "54.8", "N", "61.1", "E", "23.3", "18.6"],
    ["2009-01-01 00:00:00", "2.2", "0.079", null, null, null, null, null, null],
  ],
};

describe("Sentry, Scout and fireballs (T-121)", () => {
  it("VN-EXT-019: asks the Sentry, Scout and Fireball APIs for their summaries, and Scout for one sampled orbit", () => {
    expect(sentryUrl()).toBe("https://ssd-api.jpl.nasa.gov/sentry.api");
    expect(fireballUrl()).toBe("https://ssd-api.jpl.nasa.gov/fireball.api");
    expect(scoutUrl()).toBe("https://ssd-api.jpl.nasa.gov/scout.api");
    const u = new URL(scoutOrbitUrl("6M14621"));
    expect(u.origin + u.pathname).toBe("https://ssd-api.jpl.nasa.gov/scout.api");
    expect(Object.fromEntries(u.searchParams)).toEqual({ tdes: "6M14621", orbits: "1", "n-orbits": "1" });
  });

  it("VN-EXT-019: Sentry objects with impact probability, Palermo and Torino scale, highest Palermo first", () => {
    const s = parseSentry(SENTRY);
    expect(s.map((o) => o.des)).toEqual(["29075", "2008 JL3", "2011 TO"]);
    expect(s[2]).toEqual({
      des: "2011 TO",
      fullname: "(2011 TO)",
      h: 26.32,
      diameter_km: 0.018,
      ip: 2.952e-6,
      ps_cum: -6.15,
      ps_max: -6.15,
      ts_max: 0,
      n_imp: 1,
      range: "2064-2064",
      last_obs: "2013-01-12",
      v_inf_km_s: 8.55,
    });
    expect(s[0]!.ts_max).toBeNull();
    expect(s[1]!.v_inf_km_s).toBeNull(); // Sentry's "NaN": not computed (2006 RH120)
    expect(() => parseSentry({ signature: SENTRY.signature, error: "bad request" })).toThrow(/Sentry: bad request/);
  });

  it("VN-EXT-019: Scout objects with their scores, nulls kept, in name order; a sampled orbit where Scout gives one", () => {
    const s = parseScout(SCOUT);
    expect(s.map((o) => o.name)).toEqual(["6M14621", "P21xYz"]);
    expect(s[0]).toEqual({
      name: "6M14621",
      neo_score: 100,
      pha_score: 0,
      geocentric_score: 0,
      ieo_score: 0,
      rating: 0,
      ca_dist_ld: 7.7,
      v_inf_km_s: 7.6,
      moid_au: 0.02,
      h: 25.7,
      vmag: 19.3,
      n_obs: 50,
      arc_h: 41.94,
      unc_arcmin: 0.01,
      unc_p1_arcmin: 0.04,
      last_run: "2026-12-03 21:48",
      orbit: null,
    });
    expect(s[1]).toMatchObject({ ca_dist_ld: null, v_inf_km_s: null, rating: null });
    expect(parseScoutOrbit(SCOUT_ORBIT)).toEqual({
      epoch_jd_tdb: 2461377.5,
      e: 0.603510872533905,
      q_au: 0.9994392972954546,
      tp_jd_tdb: 2461385.470739625,
      i_deg: 1.92760447045285,
      node_deg: 232.4669490903528,
      peri_deg: 206.90411283855,
    });
    expect(parseScoutOrbit({ ...SCOUT_ORBIT, orbits: null })).toBeNull();
    expect(parseScout({ signature: SCOUT.signature, count: "0", data: [] })).toEqual([]);
  });

  it("VN-EXT-019: fireballs with a location, signed latitude and east longitude, energies in J and kt, newest first", () => {
    const f = parseFireballs(FIREBALL);
    expect(f.total).toBe(3);
    expect(f.unlocated).toBe(1);
    expect(f.events).toEqual([
      {
        date: "2026-10-04T03:14:45Z",
        energy_j: 5.4e10,
        impact_kt: 0.18,
        lat: -41.8,
        lon: -173.1,
        alt_km: 26.9,
        vel_km_s: 13.8,
      },
      {
        date: "2013-02-15T03:20:33Z",
        energy_j: 3.75e13,
        impact_kt: 440,
        lat: 54.8,
        lon: 61.1,
        alt_km: 23.3,
        vel_km_s: 18.6,
      },
    ]);
    expect(() => parseFireballs({ ...FIREBALL, fields: ["date"] })).toThrow(/no "energy" field/);
  });

  it("VN-EXT-019, VN-GEN-010: the hazard file keeps the top Sentry objects, names its sources and credit, deterministic", () => {
    const scout = parseScout(SCOUT).map((o) =>
      o.name === "6M14621" ? { ...o, orbit: parseScoutOrbit(SCOUT_ORBIT) } : o,
    );
    const h = buildHazard(parseSentry(SENTRY), scout, parseFireballs(FIREBALL), 2, "2026-12-03");
    expect(h.sentry).toMatchObject({ total: 3, kept: 2 });
    expect(h.sentry.objects.map((o) => o.des)).toEqual(["29075", "2008 JL3"]);
    expect(h.scout.objects[0]!.orbit!.e).toBeCloseTo(0.6035, 4);
    expect(h.fireballs).toMatchObject({ total: 3, unlocated: 1 });
    expect(h.retrieved).toBe("2026-12-03");
    expect(h.credit).toMatch(/CNEOS/);
    expect(h.credit).toMatch(/Sentry/);
    expect(h.credit).toMatch(/Scout/);
    expect(h.source).toMatch(/fireball\.api/);
    expect(JSON.stringify(buildHazard(parseSentry(SENTRY), scout, parseFireballs(FIREBALL), 2, "2026-12-03"))).toBe(
      JSON.stringify(h),
    );
  });
});

describe("SBDB orbit covariances (T-278)", () => {
  // sbdb.api with cov=mat: 6 elements, then the fitted non-gravitational parameters; values as strings or numbers
  const labels = ["e", "q", "tp", "node", "peri", "i", "A1", "A2"];
  const element = (name: string, value: string) => ({ name, value });
  const elements = [
    element("e", ".19"),
    element("q", ".74"),
    element("tp", "2459101.04"),
    element("om", "204.0"),
    element("w", "126.6"),
    element("i", "3.3"),
  ];
  const par = (name: string, value: string) => ({ name, value });
  const plain = [
    par("A1", "5.E-13"),
    par("A2", "-2.9E-14"),
    par("ALN", "1."),
    par("NK", "0."),
    par("NM", "2."),
    par("R0", "1."),
  ];
  const reply = (model_pars: unknown[], cov: object = {}, orbit: object = {}) => ({
    object: { spkid: "20099942", des: "99942" },
    orbit: {
      orbit_id: "220",
      equinox: "J2000",
      epoch: "2461200.5",
      first_obs: "2004-03-15",
      last_obs: "2022-04-09",
      elements: elements.map((e) => ({ ...e, value: "9" })),
      model_pars,
      covariance: {
        epoch: "2459215.5",
        labels,
        elements,
        data: labels.map((_, r) => labels.map((_, c) => String(10 * Math.min(r, c) + Math.max(r, c)))),
        ...cov,
      },
      ...orbit,
    },
  });
  const target = { id: 20099942, name: "Apophis", sstr: "99942", until: "2029-04-13" };

  it("VN-SCN-026: keeps the elements at the covariance's epoch, and A1 and A2 where they are inverse-square", () => {
    const o = parseUncertainty(reply(plain), target);
    expect(o).toMatchObject({ epoch_jd_tdb: 2459215.5, e: 0.19, q_au: 0.74, a1: 5e-13, until: "2029-04-13" });
    expect(o.cov).toHaveLength(36);
    expect(o.cov.slice(6, 10)).toEqual([6, 7, 11, 12]);
    // a comet's outgassing law, or one with a delay: the elements' block only
    for (const pars of [
      [par("A1", "1E-9"), par("A2", "1E-10")],
      [...plain, par("DT", "28.")],
    ]) {
      const c = parseUncertainty(reply(pars), target);
      expect(c.cov).toHaveLength(21);
      expect(c.cov.slice(4, 8)).toEqual([4, 5, 11, 12]);
      expect(c.a1).toBeUndefined();
    }
  });

  it("VN-SCN-026: refuses another object, a missing covariance and elements at another epoch", () => {
    expect(() => parseUncertainty(reply(plain), { ...target, id: 1 })).toThrow(/SPK-ID/);
    expect(() => parseUncertainty(reply(plain, {}, { covariance: null }), target)).toThrow(/no covariance/);
    expect(() => parseUncertainty(reply(plain, { elements: undefined }), target)).toThrow(/epoch/);
    expect(uncertaintyUrl("C/1995 O1")).toContain("sstr=C%2F1995+O1&cov=mat&full-prec=true");
  });
});
