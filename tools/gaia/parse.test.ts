import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeGaia, GAIA_STRIDE, gaiaPositionAt, PC_KM } from "../../src/core/sky/gaia.ts";
import { buildGaia, gaiaQuery, gaiaUrl, GAIA_LIMITS, parseGaiaCsv, selectGaia, teffByColour } from "./parse.ts";

// Proxima Centauri's and Barnard's Star's rows as the Gaia DR3 archive serves them (source_id 5853498713190525696
// and 4472832130942575872, retrieved 2026-12-19), a star placed at the north ecliptic pole (RA 270 deg,
// Dec 90 - 23.4392811 deg: the J2000 obliquity Horizons uses), one with no colour, and rows the cut leaves out.
const CSV = [
  "source_id,ra,dec,parallax,phot_g_mean_mag,bp_rp,teff_gspphot,pmra,pmdec,radial_velocity",
  "5853498713190525696,217.39232147200883,-62.67607511676666,768.0665391873573,8.984749,3.8045802,2829.3542,-3781.741008265163,769.4650146478623,-21.942726",
  "4472832130942575872,269.44850252543836,4.739420051112412,546.975939730948,8.1939745,2.8336968,3099.6335,-801.5509783684709,10362.394206546573,-110.46822",
  "100,270.0,66.5607189,50.0,5.0,0.82,5700.0,,,",
  "200,10.0,10.0,25.0,14.5,,,,,",
  "300,20.0,20.0,40.0,7.0,0.80,,,,",
  "400,30.0,30.0,19.0,6.0,0.5,6000.0,,,",
  "500,40.0,40.0,30.0,15.5,1.0,4500.0,,,",
  "",
].join("\r\n");

const still = { raDeg: 0, decDeg: 0, parallaxMas: 30, g: 5, pmRa: NaN, pmDec: NaN, rv: NaN };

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
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({
      sourceId: "5853498713190525696",
      raDeg: 217.39232147200883,
      decDeg: -62.67607511676666,
      parallaxMas: 768.0665391873573,
      g: 8.984749,
      bpRp: 3.8045802,
      teff: 2829.3542,
      pmRa: -3781.741008265163,
      pmDec: 769.4650146478623,
      rv: -21.942726,
    });
    expect(rows[3]!.bpRp).toBeNaN();
    expect(rows[3]!.teff).toBeNaN();
    expect(rows[3]!.pmRa).toBeNaN();
    expect(rows[3]!.rv).toBeNaN();
    expect(() => parseGaiaCsv("source_id,ra\n1,2\n")).toThrow(/no column dec/);
  });

  it("VN-EXT-020: missing temperatures come from the stars of the same BP-RP in the set; no colour stays unknown", () => {
    const rows = parseGaiaCsv(CSV);
    const t = teffByColour(rows);
    expect(t(rows[0]!)).toBeCloseTo(2829.3542, 6); // its own GSP-Phot value
    expect(t(rows[4]!)).toBeCloseTo(5700, 6); // BP-RP 0.80 shares the 0.8 bin with the 0.82 star
    expect(t(rows[3]!)).toBeNaN();
    // Between bins with data: linear in BP-RP between the bin centres (0.6 and 1.0 here).
    const mid = teffByColour([
      { ...still, sourceId: "1", bpRp: 0.6, teff: 6000 },
      { ...still, sourceId: "2", bpRp: 1.0, teff: 5000 },
    ]);
    expect(mid({ ...still, sourceId: "3", bpRp: 0.8, teff: NaN })).toBeCloseTo(5500, 6);
  });

  it("VN-EXT-020: the cut keeps parallax > 20 mas and G < 15, brightest first", () => {
    const kept = selectGaia(parseGaiaCsv(CSV));
    expect(kept.map((r) => r.sourceId)).toEqual(["100", "300", "4472832130942575872", "5853498713190525696", "200"]);
  });

  it("VN-EXT-020: positions are ecliptic J2000 at 1000/parallax pc with absolute G magnitudes", () => {
    const { buffer, count } = buildGaia(CSV);
    expect(count).toBe(5);
    const set = decodeGaia(buffer);
    expect(set.count).toBe(5);
    const at = (i: number) => Array.from(set.data.subarray(GAIA_STRIDE * i, GAIA_STRIDE * (i + 1)));
    // The north ecliptic pole star: straight up the ecliptic z axis, 20 pc away; M = 5 + 5 log10(50) - 10.
    const [x, y, z, m, teff] = at(0);
    expect(Math.hypot(x!, y!)).toBeLessThan(20 * 1e-6);
    expect(z).toBeCloseTo(20, 4);
    expect(m).toBeCloseTo(5 + 5 * Math.log10(50) - 10, 5);
    expect(teff).toBeCloseTo(5700, 1);
    // Proxima Centauri: 1.302 pc; absolute G 13.41.
    const p = at(3);
    expect(Math.hypot(p[0]!, p[1]!, p[2]!)).toBeCloseTo(1000 / 768.0665391873573, 5);
    expect(p[3]).toBeCloseTo(13.4118, 3);
    // Below the ecliptic (ecliptic latitude about -44.8 deg).
    expect(p[2]! / Math.hypot(p[0]!, p[1]!, p[2]!)).toBeCloseTo(Math.sin((-44.76 * Math.PI) / 180), 2);
    expect(at(4)[4]).toBeNaN();
    expect(at(4).slice(5)).toEqual([0, 0, 0]); // no proper motion or radial velocity: still
    // Deterministic: the same input gives the same bytes.
    expect(Buffer.from(buildGaia(CSV).buffer).equals(Buffer.from(buffer))).toBe(true);
  });

  it("VN-SCN-023: each star carries its space velocity from proper motion, parallax and radial velocity", () => {
    const set = decodeGaia(buildGaia(CSV).buffer);
    const at = (i: number) => Array.from(set.data.subarray(GAIA_STRIDE * i, GAIA_STRIDE * (i + 1)));
    // 1 pc/yr in km/s: PC_KM over a Julian year.
    const kms = PC_KM / (365.25 * 86_400);
    // Barnard's Star: tangential 4.74047 mu d = 4.74047 x 10.393347 "/yr x 1.828235 pc = 90.08 km/s; radial
    // -110.47 km/s as Gaia gives it; together 142.54 km/s, mostly towards the Sun.
    const b = at(2);
    const d = Math.hypot(b[0]!, b[1]!, b[2]!);
    const v = Math.hypot(b[5]!, b[6]!, b[7]!) * kms;
    const vr = ((b[0]! * b[5]! + b[1]! * b[6]! + b[2]! * b[7]!) / d) * kms;
    const mu = Math.hypot(-801.5509783684709, 10362.394206546573) / 1000;
    const vt = 4.740470446 * mu * (1000 / 546.975939730948);
    expect(vt).toBeCloseTo(90.08, 1);
    expect(vr).toBeCloseTo(-110.468, 2);
    expect(v).toBeCloseTo(Math.hypot(vt, 110.46822), 2);
    // Proxima Centauri: radial -21.94 km/s.
    const p = at(3);
    const dp = Math.hypot(p[0]!, p[1]!, p[2]!);
    expect(((p[0]! * p[5]! + p[1]! * p[6]! + p[2]! * p[7]!) / dp) * kms).toBeCloseTo(-21.943, 2);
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

  it("VN-SCN-023: in the committed gaia.bin Barnard's Star, 1.83 pc away, nears 1.15 pc about 11,800 CE", () => {
    const b = readFileSync(new URL("../../public/stars/gaia.bin", import.meta.url));
    const set = decodeGaia(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    // Barnard's Star: the star of the set nearest RA 269.45 deg, Dec +4.69 deg (ecliptic longitude 269.6, latitude
    // +28.2), at 1.83 pc (parallax 546.98 mas). Reference: its often quoted closest approach, 3.75 ly (1.15 pc)
    // about 11,800 CE (the PLAN's figure for VN-SCN-023); our own code's output is not the reference.
    const pos = new Float64Array(3);
    let k = -1;
    for (let i = 0; i < set.count; i++) {
      gaiaPositionAt(set, i, 0, pos);
      const d = Math.hypot(pos[0]!, pos[1]!, pos[2]!);
      if (Math.abs(d - 1.83) < 0.01 && pos[2]! / d > Math.sin((27 * Math.PI) / 180)) k = i;
    }
    expect(k).toBeGreaterThanOrEqual(0);
    let best = Infinity;
    let when = 0;
    for (let y = 0; y <= 20_000; y += 10) {
      gaiaPositionAt(set, k, y, pos);
      const d = Math.hypot(pos[0]!, pos[1]!, pos[2]!);
      if (d < best) {
        best = d;
        when = y;
      }
    }
    expect(best).toBeCloseTo(1.15, 1); // pc
    expect(Math.abs(best - 1.15)).toBeLessThan(0.02);
    expect(2000 + when).toBeGreaterThan(11_500);
    expect(2000 + when).toBeLessThan(12_100);
  });
});
