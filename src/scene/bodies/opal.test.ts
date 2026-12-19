import { describe, expect, it } from "vitest";
import { tdbFromIso } from "../../core/spaceweather/cme";
import { OPAL_FILES, OPAL_MAPS, OPAL_PLANETS, opalMapAt, opalMaps } from "./opal";

const t = (iso: string): number => tdbFromIso(iso);

describe("OPAL year selection (VN-EXT-037)", () => {
  const maps = opalMaps([
    { id: 599, year: 2015, date: "2015-01-19", file: "opal/jupiter-2015.jpg" },
    { id: 599, year: 2016, date: "2016-02-09", file: "opal/jupiter-2016.jpg" },
    { id: 599, year: 2022, date: "2022-11-12", file: "opal/jupiter-2022.jpg" },
    { id: 599, year: 2024, date: "2024-01-05", file: "opal/jupiter-2024.jpg" },
    { id: 799, year: 2014, date: "2014-11-08", file: "opal/uranus-2014.jpg" },
  ]);
  const year = (id: number, iso: string): number | undefined => maps[opalMapAt(id, t(iso), maps)]?.year;

  it("VN-EXT-037: the map of the year shown, whatever the day in that year", () => {
    expect(year(599, "2015-01-01T00:00Z")).toBe(2015);
    expect(year(599, "2015-12-31T23:00Z")).toBe(2015);
    expect(year(599, "2016-06-01T00:00Z")).toBe(2016);
    expect(year(599, "2024-12-31T00:00Z")).toBe(2024);
  });

  it("VN-EXT-037: the nearest year's map in a year OPAL missed, before the first and after the last", () => {
    expect(year(599, "2023-03-01T00:00Z")).toBe(2022);
    expect(year(599, "2023-10-01T00:00Z")).toBe(2024);
    expect(year(599, "2019-06-01T00:00Z")).toBe(2016);
    expect(year(599, "2020-06-01T00:00Z")).toBe(2022);
    expect(year(599, "1979-03-05T00:00Z")).toBe(2015);
    expect(year(599, "2031-01-01T00:00Z")).toBe(2024);
    expect(year(799, "1986-01-24T00:00Z")).toBe(2014);
  });

  it("VN-EXT-037: no map for a planet OPAL does not observe", () => {
    expect(opalMapAt(499, t("2020-01-01T00:00Z"), maps)).toBe(-1);
    expect(opalMapAt(699, t("2020-01-01T00:00Z"), maps)).toBe(-1);
  });

  it("VN-EXT-037: the shipped maps cover the four outer planets, one per planet and year, each with its file", () => {
    expect(OPAL_PLANETS).toEqual([599, 699, 799, 899]);
    const keys = OPAL_MAPS.map((m) => `${m.id}-${m.year}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [i, m] of OPAL_MAPS.entries()) {
      expect(OPAL_FILES.get(i)).toBe(m.file);
      expect(m.file).toMatch(/^textures\/opal\/(jupiter|saturn|uranus|neptune)-\d{4}\.jpg$/);
      expect(m.date.slice(0, 4)).toBe(String(m.year));
    }
    // the shipped map of the year of the time shown
    const jupiter2016 = OPAL_MAPS[opalMapAt(599, t("2016-07-04T00:00Z"))]!;
    expect(jupiter2016.year).toBe(2016);
  });
});
