import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  binMeans,
  binMeansOf,
  buildInsitu,
  chunks,
  columns,
  hapiDataUrl,
  hapiInfoUrl,
  orderedParams,
  parseHapiCsv,
  round3,
  skipSpans,
  withinInfo,
} from "./parse";

// T-109 (VN-EXT-013): CDAWeb HAPI CSV to the in-situ files: fill values dropped, binned means, 3 significant figures.

const csv = readFileSync(new URL("../../testdata/hapi/voyager-1-2012-08.csv", import.meta.url), "utf8");
const info = JSON.parse(readFileSync(new URL("../../testdata/hapi/voyager-1-info.json", import.meta.url), "utf8"));

const v1 = {
  craft: -31,
  file: "voyager-1",
  dataset: "VOYAGER1_COHO1HR_MERGED_MAG_PLASMA",
  start: "2012-08-20",
  stop: "2012-09-01",
  bin_hours: 24,
  window_days: 1095,
  series: [
    { param: "ABS_B", label: "Magnetic field strength", units: "nT", log: false },
    { param: "protonFlux1_LECP", label: "Low-energy protons", units: "per cm² s sr MeV", log: true },
    { param: "V", label: "Solar wind speed", units: "km/s", log: false },
    { param: "protonDensity", label: "Proton density", units: "per cm³", log: true },
  ],
  events: [{ date: "2012-08-25", text: "Heliopause" }],
};

describe("HAPI in-situ files (T-109)", () => {
  it("VN-EXT-013: parameters are asked for in the dataset's order (HAPI refuses others)", () => {
    expect(orderedParams(info, ["protonFlux1_LECP", "ABS_B", "V"])).toEqual(["ABS_B", "V", "protonFlux1_LECP"]);
    expect(() => orderedParams(info, ["ABS_B", "nope"])).toThrow(/nope/);
  });

  it("VN-EXT-013: CSV rows to times and values, the dataset's fill (-1e31) as missing", () => {
    const rows = parseHapiCsv(csv, [1, 1, 1, 1], [-1e31, -1e31, -1e31, -1e31]);
    expect(rows.length).toBe(288);
    expect(rows[0]!.t).toBe(Date.UTC(2012, 7, 20));
    expect(rows.every((r) => Number.isNaN(r.v[1]!))).toBe(true); // V1's plasma instrument has been off since 1980
    expect(() => parseHapiCsv('{"status":{"code":1411}}', [1, 1, 1, 1], [-1e31, -1e31, -1e31, -1e31])).toThrow(/HAPI/);
  });

  it("VN-EXT-013: daily means across the heliopause: the field rises, the heliospheric protons fall", () => {
    const rows = parseHapiCsv(csv, [1, 1, 1, 1], [-1e31, -1e31, -1e31, -1e31]);
    const days = binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 0);
    // means of the hours present, from the fixture by hand: 8 hours on 08-20, 11 on 08-31
    expect(days[0]).toBeCloseTo(0.346875, 6);
    expect(days[11]).toBeCloseTo(0.432, 6);
    const lecp = binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 3);
    expect(lecp[0]).toBeCloseTo(1.3965, 4);
    expect(lecp[11]).toBeCloseTo(0.465836, 5);
    expect(binMeans(rows, Date.UTC(2012, 7, 20), 24, 12, 1).every((v) => v === null)).toBe(true);
  });

  it("VN-EXT-013: the file: one array per series aligned to the bins, 3 significant figures, events kept", () => {
    const f = buildInsitu(v1, info, [csv], { retrieved: "2026-12-02", credit: "CDAWeb", source: "https://x" });
    expect(f).toMatchObject({ craft: -31, dataset: v1.dataset, start: "2012-08-20T00:00:00Z", stepS: 86_400 });
    expect(f.series.map((s) => s.key)).toEqual(["ABS_B", "protonFlux1_LECP", "V", "protonDensity"]);
    expect(f.series[0]!.values.length).toBe(12);
    expect(f.series[0]!.values[0]).toBe(0.347);
    expect(f.series[1]!.values[11]).toBe(0.466);
    expect(f.series[2]!.values.every((v) => v === null)).toBe(true);
    expect(f.events).toEqual(v1.events);
  });

  it("rounds to 3 significant figures and splits the span into requests of at most four years", () => {
    expect(round3(0.0012345)).toBe(0.00123);
    expect(round3(152_849)).toBe(153_000);
    expect(chunks("1977-09-06", "1985-01-01", 4)).toEqual([
      ["1977-09-06T00:00:00Z", "1981-09-06T00:00:00Z"],
      ["1981-09-06T00:00:00Z", "1985-01-01T00:00:00Z"],
    ]);
  });
});

// T-115..T-117 (VN-EXT-013): more spacecraft from three HAPI servers.

const galInfo = JSON.parse(
  readFileSync(new URL("../../testdata/hapi/galileo-cruise-info.json", import.meta.url), "utf8"),
);
const galCsv = readFileSync(new URL("../../testdata/hapi/galileo-cruise-1991-09.csv", import.meta.url), "utf8");
const galJupCsv = readFileSync(new URL("../../testdata/hapi/galileo-jupiter-1996-06.csv", import.meta.url), "utf8");
// The PDS PPI magnetospheric survey's parameter names hold spaces; its fill is 999999.99.
const galJupInfo = {
  parameters: [
    { name: "SAMPLE TIME", fill: null },
    { name: "BX_SC", fill: "999999.99" },
    { name: "B-FIELD MAGNITUDE", fill: "999999.99" },
  ],
};

describe("HAPI servers and datasets (T-115..T-117)", () => {
  it("VN-EXT-013: HAPI 3 servers (PDS PPI) are asked with dataset/start/stop, HAPI 2 (CDAWeb, AMDA) with id/time.min", () => {
    const span: [string, string] = ["1996-06-01T00:00:00Z", "1996-07-01T00:00:00Z"];
    expect(hapiDataUrl("https://p/hapi", "urn:x", ["B-FIELD MAGNITUDE"], span, "3")).toBe(
      "https://p/hapi/data?dataset=urn:x&start=1996-06-01T00:00:00Z&stop=1996-07-01T00:00:00Z&parameters=B-FIELD%20MAGNITUDE&format=csv",
    );
    expect(hapiDataUrl("https://c/hapi", "X", ["B", "V"], span)).toBe(
      "https://c/hapi/data?id=X&time.min=1996-06-01T00:00:00Z&time.max=1996-07-01T00:00:00Z&parameters=B,V&format=csv",
    );
    expect(hapiInfoUrl("https://p/hapi", "urn:x", "3")).toBe("https://p/hapi/info?dataset=urn:x");
    expect(hapiInfoUrl("https://c/hapi", "X", "2")).toBe("https://c/hapi/info?id=X");
  });

  it("VN-EXT-013: each parameter keeps its own fill (none on PDS PPI); a size [3] vector is read as its magnitude", () => {
    const info = {
      parameters: [
        { name: "Time", fill: null },
        { name: "B_comp", fill: "-1.0E31", size: [3] },
        { name: "flag", fill: "-128" },
      ],
    };
    expect(columns(info, ["B_comp", "flag"])).toEqual({ widths: [3, 1], fills: [-1e31, -128] });
    const rows = parseHapiCsv(
      "2000-01-01T00:00:00Z,3,4,12,1\n2000-01-01T00:01:00Z,3,-1.0E31,12,-128\n",
      [3, 1],
      [-1e31, -128],
    );
    expect(rows[0]!.v).toEqual([13, 1]);
    expect(rows[1]!.v.every(Number.isNaN)).toBe(true);
    // PDS PPI cuts a long response off mid-row (1996-09: about 8 MB in 100 s); that is an error, never a value
    expect(() => parseHapiCsv("1996-09-09T11:18:11.977Z,35.20\n1996-09-09T11:18:35.977Z,35.0", [1], [NaN])).toThrow(
      /cut off/,
    );
    const gal = parseHapiCsv(galCsv, columns(galInfo, ["BMAG"]).widths, columns(galInfo, ["BMAG"]).fills);
    expect(gal[0]).toEqual({ t: Date.parse("1991-09-10T01:24:08.435Z"), v: [2.518] });
  });

  it("VN-EXT-013: Galileo: the cruise averages and the Jupiter survey feed one field-strength series", () => {
    const c = {
      craft: -77,
      file: "galileo",
      server: "pds-ppi",
      dataset: "urn:nasa:pds:galileo-mag-prejup-calibrated:data-cruise-avg-rtn",
      start: "1991-09-10",
      stop: "1991-09-11",
      bin_hours: 6,
      window_days: 30,
      more: [
        {
          dataset: "urn:nasa:pds:galileo-mag-jup-calibrated:data-magspheric-survey",
          start: "1996-06-01",
          stop: "1996-06-02",
          params: { BMAG: "B-FIELD MAGNITUDE" },
        },
      ],
      series: [{ param: "BMAG", label: "Magnetic field strength", units: "nT", log: true }],
      events: [],
    };
    const f = buildInsitu(c, galInfo, [galCsv], { retrieved: "2026-12-03", credit: "PDS PPI", source: "x" }, [
      { info: galJupInfo, csv: [galJupCsv], params: { BMAG: "B-FIELD MAGNITUDE" } },
    ]);
    expect(f.dataset).toBe(`${c.dataset}, ${c.more[0]!.dataset}`);
    const v = f.series[0]!.values;
    expect(v.length).toBe(Math.ceil((Date.UTC(1996, 5, 2) - Date.UTC(1991, 8, 10)) / 21_600_000));
    // first bin 00:00-06:00 on 1991-09-10: the cruise rows at 01:24 and 05:42, by hand (2.518 + 3.461) / 2
    expect(v[0]).toBe(round3((2.518 + 3.461) / 2));
    // the Jupiter survey's first rows on 1996-06-01, by hand from the fixture (all before 06:00)
    const jup = galJupCsv
      .trim()
      .split("\n")
      .map((l) => Number(l.split(",")[1]));
    const i = (Date.UTC(1996, 5, 1) - Date.UTC(1991, 8, 10)) / 21_600_000;
    expect(v[i]).toBe(round3(jup.reduce((a, b) => a + b, 0) / jup.length));
    expect(v[100]).toBeNull(); // past the cruise fixture, before Jupiter: a gap stays a gap

    // T-135: the Jupiter survey is ~570 five-day responses (24-s to 2-s samples, ~1 GB in all), so chunks may come
    // as a lazy iterable, read one at a time and binned as they come; the result is the same
    let reads = 0;
    function* lazy(): Generator<string> {
      reads++;
      yield galJupCsv;
    }
    const g = buildInsitu(c, galInfo, [galCsv], { retrieved: "2026-12-03", credit: "PDS PPI", source: "x" }, [
      { info: galJupInfo, csv: lazy(), params: { BMAG: "B-FIELD MAGNITUDE" } },
    ]);
    expect(reads).toBe(1);
    expect(g).toEqual(f);
  });

  it("VN-EXT-013: a series may treat 0 as below resolution (Pioneer densities are given to 0.1 per cm³)", () => {
    const rows = [
      { t: Date.UTC(1990, 0, 1, 1), v: [0] },
      { t: Date.UTC(1990, 0, 1, 2), v: [0.2] },
      { t: Date.UTC(1990, 0, 2, 1), v: [0] },
    ];
    expect(binMeansOf([[rows, 0]], Date.UTC(1990, 0, 1), 24, 2)).toEqual([0.1, 0]);
    expect(binMeansOf([[rows, 0]], Date.UTC(1990, 0, 1), 24, 2, true)).toEqual([0.2, null]);
  });

  it("VN-EXT-013: requests route around spans the server cannot serve (T-135: PDS PPI, Galileo 1999-11-25)", () => {
    const skip: Array<[string, string]> = [["1999-11-25T00:00:00Z", "1999-11-25T04:08:21Z"]];
    expect(skipSpans(chunks("1999-11-21", "1999-12-01", 4, 5), skip)).toEqual([
      ["1999-11-21T00:00:00Z", "1999-11-25T00:00:00Z"],
      ["1999-11-25T04:08:21Z", "1999-11-26T00:00:00Z"],
      ["1999-11-26T00:00:00Z", "1999-12-01T00:00:00Z"],
    ]);
    // a span covering a whole request drops it; one inside a request splits it in two
    expect(
      skipSpans([["2000-01-01T00:00:00Z", "2000-01-02T00:00:00Z"]], [["1999-12-31T00:00:00Z", "2000-01-03T00:00:00Z"]]),
    ).toEqual([]);
    expect(
      skipSpans([["2000-01-01T00:00:00Z", "2000-01-02T00:00:00Z"]], [["2000-01-01T06:00:00Z", "2000-01-01T07:00:00Z"]]),
    ).toEqual([
      ["2000-01-01T00:00:00Z", "2000-01-01T06:00:00Z"],
      ["2000-01-01T07:00:00Z", "2000-01-02T00:00:00Z"],
    ]);
  });

  it("splits a 1-minute dataset into requests of a set number of days", () => {
    expect(chunks("2000-01-20", "2000-04-01", 4, 30)).toEqual([
      ["2000-01-20T00:00:00Z", "2000-02-19T00:00:00Z"],
      ["2000-02-19T00:00:00Z", "2000-03-20T00:00:00Z"],
      ["2000-03-20T00:00:00Z", "2000-04-01T00:00:00Z"],
    ]);
  });
});

// T-133 (VN-EXT-013): Juno's magnetometer from CDPP AMDA (HAPI 2.0): the cruise and Jupiter 1-minute datasets.

const fixture = (name: string): string => readFileSync(new URL(`../../testdata/hapi/${name}`, import.meta.url), "utf8");
const junoCruiseInfo = JSON.parse(fixture("juno-cruise-info.json"));
const junoOrbInfo = JSON.parse(fixture("juno-orb-info.json"));
const meanOf = (csv: string): number => {
  const xs = csv
    .trim()
    .split("\n")
    .map((l) => Number(l.split(",")[1]));
  return xs.reduce((a, b) => a + b, 0) / xs.length;
};

describe("CDPP AMDA (T-133)", () => {
  const juno = {
    craft: -61,
    file: "juno",
    server: "amda",
    dataset: "juno-fgm-cruise60",
    start: "2013-10-08",
    stop: "2013-10-10",
    bin_hours: 6,
    window_days: 30,
    more: [
      {
        dataset: "juno-fgm-orb60",
        start: "2016-08-27",
        stop: "2016-08-28",
        params: { juno_fgm_cruise60_mag: "juno_fgm_orb60_mag" },
      },
    ],
    series: [{ param: "juno_fgm_cruise60_mag", label: "Magnetic field strength", units: "nT", log: true }],
    events: [],
  };

  it("VN-EXT-013: AMDA's fill is -1e31 per parameter, and a span with no data comes back as two fill rows", () => {
    const { widths, fills } = columns(junoCruiseInfo, ["juno_fgm_cruise60_mag"]);
    expect(fills).toEqual([-1e31]);
    // 2013-10-09 19:00-19:30, Earth flyby: the calibrated cruise data stop at midnight before it
    const empty = parseHapiCsv(fixture("juno-cruise-2013-10-09-empty.csv"), widths, fills);
    expect(empty.length).toBe(2);
    expect(empty.every((r) => Number.isNaN(r.v[0]!))).toBe(true);
    // millisecond timestamps
    const rows = parseHapiCsv(fixture("juno-cruise-2013-10-08.csv"), widths, fills);
    expect(rows[0]).toEqual({ t: Date.parse("2013-10-08T23:40:31.472Z"), v: [15.428] });
  });

  it("VN-EXT-013: Juno: the cruise and the Jupiter datasets feed one field-strength series, 6-hour means", () => {
    const cruise = fixture("juno-cruise-2013-10-08.csv");
    const orb = fixture("juno-orb-2016-08-27.csv");
    const f = buildInsitu(
      juno,
      junoCruiseInfo,
      [cruise, fixture("juno-cruise-2013-10-09-empty.csv")],
      { retrieved: "2026-12-09", credit: "AMDA", source: "x" },
      [{ info: junoOrbInfo, csv: [orb], params: juno.more[0]!.params }],
    );
    expect(f.dataset).toBe("juno-fgm-cruise60, juno-fgm-orb60");
    const v = f.series[0]!.values;
    const bin = (ms: number) => (ms - Date.UTC(2013, 9, 8)) / 21_600_000;
    expect(v.length).toBe(bin(Date.UTC(2016, 7, 28)));
    // 18:00-24:00 on 2013-10-08: the 19 rows after 23:40, by hand; the flyby day's fill rows leave no value
    expect(v[3]).toBe(round3(meanOf(cruise)));
    expect(v[bin(Date.UTC(2013, 9, 9, 18))]).toBeNull();
    // perijove 1, 2016-08-27 12:00-12:30: 117,000 to 347,000 nT, the bin's mean by hand
    expect(v[bin(Date.UTC(2016, 7, 27, 12))]).toBe(round3(meanOf(orb)));
    expect(v[bin(Date.UTC(2016, 7, 27, 12))]).toBeGreaterThan(100_000);
  });

  it("VN-EXT-013: AMDA refuses any request reaching outside the /info range (HAPI 1405), so requests are clamped to it", () => {
    // juno-fgm-cruise60: 2011-08-25T15:19:56Z to 2016-06-29T23:54:31Z
    const spans = chunks("2011-08-25", "2016-06-30", 4, 30);
    const clamped = withinInfo(spans, junoCruiseInfo);
    expect(clamped[0]).toEqual(["2011-08-25T15:19:56Z", "2011-09-24T00:00:00Z"]);
    expect(clamped.at(-1)).toEqual(["2016-06-29T00:00:00Z", "2016-06-29T23:54:31Z"]);
    expect(clamped.length).toBe(spans.length);
    // a request wholly outside the range is dropped; no range in /info leaves the requests as they are
    expect(withinInfo([["2016-07-01T00:00:00Z", "2016-07-02T00:00:00Z"]], junoCruiseInfo)).toEqual([]);
    expect(withinInfo(spans, { parameters: [] })).toEqual(spans);
  });

  it("VN-EXT-013: data/insitu.json: Juno and Rosetta come from AMDA, credited to AMDA and the data's archive", () => {
    const cfg = JSON.parse(fixture("../../data/insitu.json")) as {
      servers: Record<string, { credit: string; clamp?: boolean }>;
      spacecraft: Array<{ craft: number; server?: string; credit?: string; chunk_days?: number }>;
    };
    for (const [craft, archive] of [
      [-61, "JNO-J-3-FGM-CAL-V1.0"],
      [-226, "RPC-MAG"],
    ] as const) {
      const c = cfg.spacecraft.find((s) => s.craft === craft)!;
      expect(c.server).toBe("amda");
      expect(cfg.servers.amda!.clamp).toBe(true);
      expect(c.credit).toContain(cfg.servers.amda!.credit);
      expect(c.credit).toContain(archive);
      // 1-minute data: ~46 kB a day, so 30-day requests of ~1.4 MB (measured 2026-12-09)
      expect(c.chunk_days).toBe(30);
    }
  });
});
