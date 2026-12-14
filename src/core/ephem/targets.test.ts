import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseUtc } from "../time/scales";
import { createEphemeris, type EphemerisManifest } from "./ephemeris";

// T-240 (VN-CAT-010): the mission targets on the shipped ephemeris (F3). Apophis passes about 38,000 km from Earth's
// centre on 2029-04-13 around 21:46 UTC (NASA/JPL CNEOS), inside geostationary distance (42,164 km).

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;

describe("mission targets on F3", () => {
  it("VN-CAT-010: Apophis passes within 38,000 +- 1,000 km of Earth's centre on 2029-04-13", async () => {
    const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
    const t0 = parseUtc("2029-04-13T18:00:00Z");
    await eph.load(t0, [399, 20099942]);
    const a = new Float64Array(6);
    const e = new Float64Array(6);
    let best = { d: Infinity, t: 0 };
    for (let t = t0; t <= t0 + 8 * 3600; t += 60) {
      expect(eph.state(20099942, t, a)).toBe("ok");
      expect(eph.state(399, t, e)).toBe("ok");
      const d = Math.hypot(a[0]! - e[0]!, a[1]! - e[1]!, a[2]! - e[2]!);
      if (d < best.d) best = { d, t };
    }
    expect(Math.abs(best.d - 38_000)).toBeLessThan(1_000);
    expect(best.d).toBeLessThan(42_164);
    expect(Math.abs(best.t - parseUtc("2029-04-13T21:46:00Z"))).toBeLessThan(30 * 60);
  });

  it("VN-CAT-010: every mission target has an ephemeris from 1900 to 2100", () => {
    const ids = [
      20099942, 20486958, 20065803, 20000016, 20152830, 20052246, 20003548, 20015094, 20011351, 20021900, 20000617,
    ];
    const eph = createEphemeris(manifest, async () => new Uint8Array());
    for (const id of ids) {
      const c = eph.coverage(id)!;
      expect(c.start, String(id)).toBeLessThanOrEqual(parseUtc("1900-01-02T00:00:00Z"));
      expect(c.end, String(id)).toBeGreaterThanOrEqual(parseUtc("2099-12-31T00:00:00Z"));
    }
  });
});
