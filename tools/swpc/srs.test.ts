import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildSrsYear, currentYearUrls, listingNames, parseDsd, parseSrs, untarGz, yearUrls } from "./srs.ts";

const fixture = (f: string) => readFileSync(new URL(`../../testdata/swpc/${f}`, import.meta.url), "latin1");

/** A minimal ustar archive (one header block per file, contents padded to 512 bytes). */
function tar(files: Record<string, string>): Uint8Array {
  const blocks: Buffer[] = [];
  for (const [name, text] of Object.entries(files)) {
    const h = Buffer.alloc(512);
    h.write(name, 0, "latin1");
    h.write("0000644\0", 100);
    h.write(`${Buffer.byteLength(text, "latin1").toString(8).padStart(11, "0")}\0`, 124);
    h.write("0", 156);
    h.write("ustar\0", 257);
    blocks.push(h, Buffer.from(text, "latin1"), Buffer.alloc((512 - (Buffer.byteLength(text) % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(blocks));
}

describe("T-162: NOAA SWPC solar region summaries (VN-EXT-033)", () => {
  it("VN-EXT-033: the regions of the 2003-10-28 summary (the Halloween storms), positions valid at 00:00 UTC", () => {
    const r = parseSrs(fixture("srs-20031028.txt"))!;
    expect(r.date).toBe("2003-10-28");
    expect(r.regions).toHaveLength(8);
    // 0486 S16E18 283 2180 Fkc 19 74: south and east are negative
    expect(r.regions.find((x) => x[0] === 486)).toEqual([486, -16, -18, 2180, 19, 74]);
    expect(r.regions.find((x) => x[0] === 484)).toEqual([484, 3, 54, 1440, 10, 29]);
    // plages without spots (IA) are not regions with sunspots
    expect(r.regions.some((x) => x[0] === 482)).toBe(false);
  });

  it("VN-EXT-033: the 1996 upper-case layout with no regions, and a 2026 report with a region past the limb", () => {
    const old = parseSrs(fixture("srs-19960410.txt"))!;
    expect(old).toEqual({ date: "1996-04-10", regions: [] });
    const now = parseSrs(fixture("srs-20261204.txt"))!;
    expect(now.date).toBe("2026-12-04");
    expect(now.regions.map((x) => x[0])).toEqual([4583, 4584, 4585, 4587, 4588]);
    expect(now.regions.find((x) => x[0] === 4585)).toEqual([4585, 9, 91, 10, 2, 1]);
    expect(parseSrs("not a report")).toBeNull();
  });

  it("VN-EXT-033: the SESC daily sunspot number in both DSD layouts", () => {
    const d = parseDsd(fixture("dsd-2003-excerpt.txt"));
    expect(d.find((x) => x.date === "2003-10-29")).toEqual({ date: "2003-10-29", ssn: 330 });
    expect(d).toHaveLength(6);
    expect(parseDsd(fixture("dsd-1996-excerpt.txt"))).toEqual([{ date: "1996-01-01", ssn: 25 }]);
  });

  it("VN-EXT-033: a year's file joins both sources by day", () => {
    const y = buildSrsYear(2003, [fixture("srs-20031028.txt")], [fixture("dsd-2003-excerpt.txt")], {
      retrieved: "2026-12-04",
      source: "test",
    });
    expect(y.days.map((d) => d.date)).toEqual([
      "2003-10-26",
      "2003-10-27",
      "2003-10-28",
      "2003-10-29",
      "2003-10-30",
      "2003-10-31",
    ]);
    const d28 = y.days[2]!;
    expect(d28.ssn).toBe(230);
    expect(d28.regions).toHaveLength(8);
    expect(y.days[3]!.regions).toBeNull();
    expect(y.credit).toMatch(/NOAA Space Weather Prediction Center/);
  });

  it("VN-EXT-033: the yearly archive is unpacked without a tar program", () => {
    const files = untarGz(tar({ "2003_SRS/20031028SRS.txt": fixture("srs-20031028.txt"), "2003_SRS/a.txt": "x" }));
    expect([...files.keys()]).toEqual(["2003_SRS/20031028SRS.txt", "2003_SRS/a.txt"]);
    expect(parseSrs(files.get("2003_SRS/20031028SRS.txt")!)!.regions).toHaveLength(8);
  });

  it("VN-EXT-033: archive URLs and FTP listings", () => {
    expect(yearUrls(2003).srs).toBe("ftp://ftp.swpc.noaa.gov/pub/warehouse/2003/2003_SRS.tar.gz");
    expect(currentYearUrls(2026).dsd[3]).toBe("ftp://ftp.swpc.noaa.gov/pub/indices/old_indices/2026Q4_DSD.txt");
    expect(
      listingNames(
        "-rw-r--r--   1 ftp      ftp           999 Jan  1  2026 20260101SRS.txt\r\n-rw-r--r--   1 ftp ftp 987 Jan  2  2026 20260102SRS.txt\n",
      ),
    ).toEqual(["20260101SRS.txt", "20260102SRS.txt"]);
  });
});
