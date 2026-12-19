import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flareGlow } from "../../src/core/spaceweather/particles";
import type { Flare } from "../../src/core/spaceweather/types";
import { flsumFlares, parseXrsReport } from "../ncei/flares";
import { readHdf5Columns } from "../ncei/hdf5";
import { flsumFile, reportFiles } from "./build";
import { matchFlareClasses } from "./match";
import { parseCmes } from "./parse";

// F1: testdata/ncei holds an excerpt of NCEI's yearly GOES XRS reports (2010, 2011, 2014 lines, verbatim) and the
// GOES-18 XRS flare summary for 2024-05-08..10, trimmed with the netCDF library from NCEI's file, so its HDF5 layout
// (dense links, continuation blocks, shuffle and deflate chunks, variable-length strings) is the real one.
const testdata = (name: string): URL => new URL(`../../testdata/ncei/${name}`, import.meta.url);
const report = parseXrsReport(readFileSync(testdata("goes-xrs-report-excerpt.txt"), "utf8"), "GOES XRS report");
const g18cols = readHdf5Columns(new Uint8Array(readFileSync(testdata("flsum-g18-2024-05-08.nc"))));
const g18 = flsumFlares(g18cols, "GOES-18 XRS flare summary");

const flare = (begin: string, source: string | null = null): Flare => ({
  id: `${begin.slice(0, 16)}:00-FLR-001`,
  begin: `${begin.slice(0, 16)}Z`,
  class: null,
  source,
});

describe("NCEI GOES XRS flare lists (T-263)", () => {
  it("VN-EXT-034: the yearly report's fixed columns: times, class with the implied point, location", () => {
    // 2011-02-15 X2.2 from NOAA region 11158, the first X flare of cycle 24 (start 01:44, maximum 01:56, end 02:06)
    expect(report.find((f) => f.begin === "2011-02-15T01:44Z")).toEqual({
      begin: "2011-02-15T01:44Z",
      peak: "2011-02-15T01:56Z",
      end: "2011-02-15T02:06Z",
      class: "X2.2",
      source: null,
      list: "GOES XRS report",
    });
    expect(report.find((f) => f.begin === "2014-01-01T18:40Z")).toMatchObject({ class: "M9.9", source: "S14W47" });
    // a location followed by its optical class ("N16W63SF") keeps only the location
    expect(report.find((f) => f.begin === "2010-04-02T23:57Z")).toMatchObject({
      class: "B1.7",
      source: "N16W63",
      end: "2010-04-03T00:04Z",
    });
    // an end and maximum past midnight fall on the next day
    expect(report.find((f) => f.begin === "2014-01-11T23:57Z")).toMatchObject({
      peak: "2014-01-12T00:05Z",
      end: "2014-01-12T00:09Z",
    });
    // every line of the excerpt is a flare
    expect(report).toHaveLength(
      readFileSync(testdata("goes-xrs-report-excerpt.txt"), "utf8").trim().split("\n").length,
    );
  });

  it("VN-EXT-034: the HDF5 reader gives every variable of the GOES-R summary in full", () => {
    expect([...g18cols.keys()]).toEqual([
      "background_flux",
      "flare_class",
      "flare_id",
      "integrated_flux",
      "sequential_flare_num",
      "status",
      "time",
      "xrsb_flux",
    ]);
    for (const c of g18cols.values()) expect(c).toHaveLength(170);
    const status = g18cols.get("status") as string[];
    expect(new Set(status)).toEqual(new Set(["EVENT_START", "EVENT_PEAK", "EVENT_END", "POST_EVENT"]));
    // the first rows, read with h5py from the same file
    expect((g18cols.get("time") as number[]).slice(0, 3)).toEqual([768400200, 768400920, 768401040]);
    expect((g18cols.get("flare_id") as number[]).slice(0, 3)).toEqual([202405080030, 202405080030, 202405080044]);
    expect((g18cols.get("flare_class") as string[]).slice(0, 4)).toEqual(["", "C8.4", "", "C9.3"]);
    expect((g18cols.get("sequential_flare_num") as number[]).slice(0, 6)).toEqual([1, 1, 2, 2, 2, 0]);
  });

  it("VN-EXT-034: summary rows become one flare per ID, overlapping flares kept apart", () => {
    // NOAA SWPC: the X1.0 of 2024-05-08 from region 13664 peaked at 05:09 UTC
    expect(g18.find((f) => f.begin === "2024-05-08T04:37Z")).toEqual({
      begin: "2024-05-08T04:37Z",
      peak: "2024-05-08T05:09Z",
      end: "2024-05-08T05:32Z",
      class: "X1.0",
      source: null,
      list: "GOES-18 XRS flare summary",
    });
    // the C8.4 at 00:30 never ended before the C9.3 at 00:44 began (sequential_flare_num 2): both kept
    expect(g18.slice(0, 2).map((f) => [f.begin, f.class, f.end])).toEqual([
      ["2024-05-08T00:30Z", "C8.4", null],
      ["2024-05-08T00:44Z", "C9.3", "2024-05-08T00:53Z"],
    ]);
    expect(g18.every((f) => /^[ABCMX]\d+\.\d$/.test(f.class))).toBe(true);
  });
});

describe("DONKI flares matched to GOES classes (T-263)", () => {
  it("VN-EXT-034: the Gannon storm's DONKI flares take their GOES-18 class by start time", () => {
    const linked = parseCmes(
      JSON.parse(readFileSync(new URL("../../testdata/donki/cme-2024-05-08.json", import.meta.url), "utf8")),
    ).flares;
    const m = matchFlareClasses(linked, [report, g18]);
    const byId = Object.fromEntries(m.flares.map((f) => [f.id, f.class]));
    // DONKI's 04:20 is GOES-18's 04:21 M3.5; DONKI's 04:37 is the X1.0
    expect(byId["2024-05-08T04:20:00-FLR-001"]).toBe("M3.5");
    expect(byId["2024-05-08T04:37:00-FLR-001"]).toBe("X1.0");
    expect(m.matched).toBe(m.flares.length);
  });

  it("VN-EXT-034: no event within 10 minutes, or one minutes apart elsewhere on the disk, leaves the class unset", () => {
    const m = matchFlareClasses(
      [
        flare("2011-02-15T01:44", "S20W12"), // X2.2, the report gives no place: time decides
        flare("2014-01-01T18:41", "S15W45"), // M9.9 at S14W47: agrees
        flare("2014-01-01T18:43", "N20E40"), // M9.9 at S14W47, 3 minutes apart: elsewhere, no match
        flare("2014-01-01T18:40", "N20E40"), // the same start minute: matched wherever the CME's source was
        flare("2011-02-15T03:00"), // nothing listed within 10 minutes
      ],
      [report, g18],
    );
    expect(m.flares.map((f) => f.class)).toEqual(["X2.2", "M9.9", null, "M9.9", null]);
    expect(m.matched).toBe(3);
  });

  it("VN-EXT-034: the nearest start wins, then the earlier list", () => {
    const a = { begin: "2024-05-08T04:35Z", peak: null, end: null, class: "M1.0", source: null, list: "a" };
    const b = { ...a, begin: "2024-05-08T04:37Z", class: "X1.0", list: "b" };
    const c = { ...b, class: "X1.1", list: "c" };
    expect(matchFlareClasses([flare("2024-05-08T04:37")], [[a], [b], [c]]).flares[0]!.class).toBe("X1.0");
    expect(matchFlareClasses([flare("2024-05-08T04:37")], [[c], [b]]).flares[0]!.class).toBe("X1.1");
  });

  it("VN-EXT-034: a matched class sets the flare's brightness and size; unmatched keeps the default", () => {
    const peak = (cls: string | null): number => flareGlow(cls, 600);
    expect(peak("X1.0")).toBeGreaterThan(peak("M3.5"));
    expect(peak("M3.5")).toBeGreaterThan(peak("C8.4"));
    expect(peak(null)).toBeGreaterThan(peak("C8.4"));
    expect(peak(null)).toBeLessThan(peak("M3.5"));
  });
});

describe("NCEI files (T-263)", () => {
  it("VN-EXT-034: the yearly reports from the span start to 2017, and the newest whole-mission summary", () => {
    expect(reportFiles("2015-03-01")).toEqual([
      "goes-xrs-report_2015.txt",
      "goes-xrs-report_2016.txt",
      "goes-xrs-report_2017-ytd.txt",
    ]);
    const listing =
      '<a href="2024/">2024/</a> <a href="sci_xrsf-l2-flsum_g18_s20220617_e20261217_v2-2-2.nc">x</a>' +
      ' <a href="sci_xrsf-l2-flsum_g18_s20220617_e20261218_v2-2-2.nc">sci_xrsf-l2-flsum_g18_s20220617_e20261218_v2-2-2.nc</a>';
    expect(flsumFile(listing, "18")).toEqual({
      name: "sci_xrsf-l2-flsum_g18_s20220617_e20261218_v2-2-2.nc",
      end: "2026-12-18",
    });
    expect(flsumFile(listing, "16")).toBeNull();
  });
});
