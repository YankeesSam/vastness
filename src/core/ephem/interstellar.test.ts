import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AU_KM, BODIES } from "../constants";
import { parseUtc } from "../time/scales";
import { createEphemeris, type EphemerisManifest } from "./ephemeris";
import { stateToConic } from "./illustrative";

// T-241 (VN-CAT-011): the interstellar visitors on the shipped ephemeris (F3). Perihelion dates, distances and
// eccentricities from VN-CAT-011 (JPL SBDB): 1I/'Oumuamua 2017-09-09 at 0.256 AU, e 1.20; 2I/Borisov 2019-12-08 at
// 2.01 AU, e 3.36; 3I/ATLAS 2025-10-29 at 1.36 AU, e about 6.1.

const dir = new URL("../../../public/ephem/", import.meta.url);
const manifest = JSON.parse(readFileSync(new URL("manifest.json", dir), "utf8")) as EphemerisManifest;
const DAY = 86400;

const VISITORS = [
  { id: 50788063, name: "'Oumuamua", date: "2017-09-09", q: 0.256, qTol: 0.002, e: 1.2, eTol: 0.01 },
  { id: 1003639, name: "Borisov", date: "2019-12-08", q: 2.01, qTol: 0.01, e: 3.36, eTol: 0.01 },
  { id: 1004083, name: "ATLAS", date: "2025-10-29", q: 1.36, qTol: 0.01, e: 6.1, eTol: 0.15 },
];

describe("interstellar visitors on F3 (T-241)", () => {
  for (const v of VISITORS) {
    it(`VN-CAT-011: ${v.name} reaches perihelion on ${v.date} at ${v.q} AU on a hyperbola of e ${v.e}`, async () => {
      const eph = createEphemeris(manifest, async (file) => readFileSync(new URL(file, dir)));
      const mid = parseUtc(`${v.date}T12:00:00Z`);
      await eph.load(mid, [v.id]);
      const s = new Float64Array(6);
      let best = { r: Infinity, t: 0, e: 0 };
      for (let t = mid - 5 * DAY; t <= mid + 5 * DAY; t += 600) {
        expect(eph.state(v.id, t, s)).toBe("ok");
        const r = Math.hypot(s[0]!, s[1]!, s[2]!);
        if (r < best.r) best = { r, t, e: stateToConic(s, BODIES[10].gmKm3S2)[1]! };
      }
      expect(Math.abs(best.r / AU_KM - v.q)).toBeLessThan(v.qTol);
      expect(Math.abs(best.t - mid)).toBeLessThan(DAY);
      expect(Math.abs(best.e - v.e)).toBeLessThan(v.eTol);
    });
  }

  it("VN-CAT-011: each spans 1900-2100 and carries a hyperbolic illustrative edge beyond both ends", () => {
    for (const v of VISITORS) {
      const o = manifest.objects.find((x) => x.id === v.id)!;
      expect(o.illustrative?.before?.elements[1]).toBeGreaterThan(1);
      expect(o.illustrative?.after?.elements[1]).toBeGreaterThan(1);
      const eph = createEphemeris(manifest, async () => new Uint8Array());
      expect(eph.coverage(v.id)!.start).toBeLessThanOrEqual(parseUtc("1900-01-02T00:00:00Z"));
      expect(eph.coverage(v.id)!.end).toBeGreaterThanOrEqual(parseUtc("2099-12-31T00:00:00Z"));
    }
  });
});
