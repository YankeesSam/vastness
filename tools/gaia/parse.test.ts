import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeGaia, GAIA_STRIDE } from "../../src/core/sky/gaia.ts";
import { buildGaia, gaiaQuery, gaiaUrl, GAIA_LIMITS, parseGaiaCsv, selectGaia, teffByColour } from "./parse.ts";

// Proxima Centauri's row as the Gaia DR3 archive serves it (source_id 5853498713190525696), a star placed at the
// north ecliptic pole (RA 270 deg, Dec 90 - 23.4392811 deg: the J2000 obliquity Horizons uses), one with no colour,
// and rows the cut leaves out.
const CSV = [
  "source_id,ra,dec,parallax,phot_g_mean_mag,bp_rp,teff_gspphot",
  "5853498713190525696,217.39232147200883,-62.67607511676666,768.0665391873573,8.984749,3.8210106,3071.2",
  "100,270.0,66.5607189,50.0,5.0,0.82,5700.0",
  "200,10.0,10.0,25.0,14.5,,",
  "300,20.0,20.0,40.0,7.0,0.80,",
  "400,30.0,30.0,19.0,6.0,0.5,6000.0",
  "500,40.0,40.0,30.0,15.5,1.0,4500.0",
  "",
].join("\r\n");

describe("Gaia DR3 neighbourhood (VN-EXT-020)", () => {
  it("VN-EXT-020: the ADQL cut is parallax, parallax_over_error and magnitude limited, ordered, on the TAP sync URL", () => {
    const q = gaiaQuery();
    expect(q).toContain("FROM gaiadr3.gaia_source");
    expect(q).toContain(`parallax > ${GAIA_LIMITS.parallaxMinMas}`);
    expect(q).toContain(`parallax_over_error > ${GAIA_LIMITS.parallaxOverErrorMin}`);
    expect(q).toContain(`phot_g_mean_mag < ${GAIA_LIMITS.gMax}`);
    expect(q).toMatch(/ORDER BY source_id$/);
    const u = new URL(gaiaUrl());
    expect(u.origin + u.pathname).toBe("https://gea.esac.esa.int/tap-server/tap/sync");
    expect(u.searchParams.get("LANG")).toBe("ADQL");
    expect(u.searchParams.get("FORMAT")).toBe("csv");
    expect(u.searchParams.get("QUERY")).toBe(q);
    // Measured on the archive (session 38): 28,957 stars within 50 pc at parallax_over_error > 10 and G < 15.
    expect(GAIA_LIMITS).toEqual({ parallaxMinMas: 20, parallaxOverErrorMin: 10, gMax: 15 });
  });

  it("VN-EXT-020: CSV rows parse with empty fields as missing; a wrong header is refused", () => {
    const rows = parseGaiaCsv(CSV);
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({
      sourceId: "5853498713190525696",
      raDeg: 217.39232147200883,
      decDeg: -62.67607511676666,
      parallaxMas: 768.0665391873573,
      g: 8.984749,
      bpRp: 3.8210106,
      teff: 3071.2,
    });
    expect(rows[2]!.bpRp).toBeNaN();
    expect(rows[2]!.teff).toBeNaN();
    expect(() => parseGaiaCsv("source_id,ra\n1,2\n")).toThrow(/no column dec/);
  });

  it("VN-EXT-020: missing temperatures come from the stars of the same BP-RP in the set; no colour stays unknown", () => {
    const rows = parseGaiaCsv(CSV);
    const t = teffByColour(rows);
    expect(t(rows[0]!)).toBeCloseTo(3071.2, 6); // its own GSP-Phot value
    expect(t(rows[3]!)).toBeCloseTo(5700, 6); // BP-RP 0.80 shares the 0.8 bin with the 0.82 star
    expect(t(rows[2]!)).toBeNaN();
    // Between bins with data: linear in BP-RP between the bin centres (0.6 and 1.0 here).
    const mid = teffByColour([
      { sourceId: "1", raDeg: 0, decDeg: 0, parallaxMas: 30, g: 5, bpRp: 0.6, teff: 6000 },
      { sourceId: "2", raDeg: 0, decDeg: 0, parallaxMas: 30, g: 5, bpRp: 1.0, teff: 5000 },
    ]);
    expect(mid({ sourceId: "3", raDeg: 0, decDeg: 0, parallaxMas: 30, g: 5, bpRp: 0.8, teff: NaN })).toBeCloseTo(
      5500,
      6,
    );
  });

  it("VN-EXT-020: the cut keeps parallax > 20 mas and G < 15, brightest first", () => {
    const kept = selectGaia(parseGaiaCsv(CSV));
    expect(kept.map((r) => r.sourceId)).toEqual(["100", "300", "5853498713190525696", "200"]);
  });

  it("VN-EXT-020: positions are ecliptic J2000 at 1000/parallax pc with absolute G magnitudes", () => {
    const { buffer, count } = buildGaia(CSV);
    expect(count).toBe(4);
    const set = decodeGaia(buffer);
    expect(set.count).toBe(4);
    const at = (i: number) => Array.from(set.data.subarray(GAIA_STRIDE * i, GAIA_STRIDE * (i + 1)));
    // The north ecliptic pole star: straight up the ecliptic z axis, 20 pc away; M = 5 + 5 log10(50) - 10.
    const [x, y, z, m, teff] = at(0);
    expect(Math.hypot(x!, y!)).toBeLessThan(20 * 1e-6);
    expect(z).toBeCloseTo(20, 4);
    expect(m).toBeCloseTo(5 + 5 * Math.log10(50) - 10, 5);
    expect(teff).toBeCloseTo(5700, 1);
    // Proxima Centauri: 1.302 pc; absolute G 13.41.
    const p = at(2);
    expect(Math.hypot(p[0]!, p[1]!, p[2]!)).toBeCloseTo(1000 / 768.0665391873573, 5);
    expect(p[3]).toBeCloseTo(13.4118, 3);
    // Below the ecliptic (ecliptic latitude about -44.8 deg).
    expect(p[2]! / Math.hypot(p[0]!, p[1]!, p[2]!)).toBeCloseTo(Math.sin((-44.76 * Math.PI) / 180), 2);
    expect(at(3)[4]).toBeNaN();
    // Deterministic: the same input gives the same bytes.
    expect(Buffer.from(buildGaia(CSV).buffer).equals(Buffer.from(buffer))).toBe(true);
  });

  it("VN-EXT-020: the committed public/stars/gaia.bin holds the cut; its nearest star is Proxima Centauri", () => {
    const b = readFileSync(new URL("../../public/stars/gaia.bin", import.meta.url));
    const set = decodeGaia(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    expect(set.count).toBe(28957);
    let near = Infinity;
    let far = 0;
    for (let i = 0; i < set.count; i++) {
      const o = GAIA_STRIDE * i;
      const d = Math.hypot(set.data[o]!, set.data[o + 1]!, set.data[o + 2]!);
      near = Math.min(near, d);
      far = Math.max(far, d);
    }
    expect(near).toBeCloseTo(1.302, 3); // Proxima Centauri, 1.302 pc (parallax 768.07 mas)
    expect(far).toBeLessThanOrEqual(50);
  });
});
