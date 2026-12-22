import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BODIES } from "./constants";
import { createEphemeris, type EphemerisManifest } from "./ephem/ephemeris";
import { BARYCENTRE_ID, sampleWobble, strongestPeriodYears, wobbleLabel, type WobblePath } from "./wobble";

// T-276 (VN-SCN-024): the Sun's path about the solar-system barycentre, on the shipped ephemeris (F3).

const dir = new URL("../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const YEAR = 365.25 * 86400;
const R_SUN = BODIES[10].radiusKm;

async function shipped(): Promise<WobblePath> {
  const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
  const path = await sampleWobble(eph);
  expect(path).not.toBeNull();
  return path!;
}

describe("the Sun's wobble", () => {
  it("VN-SCN-024: the path covers 1900-2100 and stays within 2.3 solar radii of the barycentre", async () => {
    const p = await shipped();
    const n = p.t.length;
    expect(p.t[0]! / YEAR + 2000).toBeCloseTo(1900, 1);
    expect(p.t[n - 1]! / YEAR + 2000).toBeCloseTo(2100, 1);
    let max = 0;
    for (let i = 0; i < n; i++) max = Math.max(max, Math.hypot(p.km[3 * i]!, p.km[3 * i + 1]!, p.km[3 * i + 2]!));
    expect(max / R_SUN).toBeLessThan(2.3);
    expect(max / R_SUN).toBeGreaterThan(1.5);
  });

  it("VN-SCN-024: the path is the Sun from the barycentre: opposite to the stored barycentre from the Sun", async () => {
    const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
    const p = (await sampleWobble(eph))!;
    const s = new Float64Array(6);
    for (const i of [0, 700, p.t.length - 1]) {
      expect(eph.state(BARYCENTRE_ID, p.t[i]!, s)).toBe("ok");
      for (let k = 0; k < 3; k++) expect(p.km[3 * i + k]).toBeCloseTo(-s[k]!, 6);
    }
  });

  it("VN-SCN-024: the strongest period is Jupiter's 11.86 years within 5 percent", async () => {
    const years = strongestPeriodYears(await shipped());
    expect(Math.abs(years / 11.86 - 1)).toBeLessThan(0.05);
  });

  it("VN-SCN-024: the period finder returns the stronger of two circular motions", () => {
    const n = 2436;
    const t = Float64Array.from({ length: n }, (_, i) => i * 30 * 86400);
    const km = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) {
      const y = t[i]! / YEAR;
      km[3 * i] = 5 * Math.cos((2 * Math.PI * y) / 20) + 2 * Math.cos((2 * Math.PI * y) / 8) + 40;
      km[3 * i + 1] = 5 * Math.sin((2 * Math.PI * y) / 20) + 2 * Math.sin((2 * Math.PI * y) / 8) - 7;
    }
    expect(Math.abs(strongestPeriodYears({ t, km }) / 20 - 1)).toBeLessThan(0.02);
  });

  it("VN-SCN-024: no path without the barycentre in the ephemeris; the label gives the distance in solar radii", async () => {
    const none = createEphemeris({ ...manifest, objects: [] }, async () => new Uint8Array());
    expect(await sampleWobble(none)).toBeNull();
    expect(wobbleLabel(1.5 * R_SUN)).toBe("Barycentre, 1.50 solar radii from the Sun's centre");
  });
});
