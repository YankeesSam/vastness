import { describe, expect, it } from "vitest";
import { AU_KM } from "./constants";
import {
  earthPosition,
  meetTime,
  orbitPosition,
  SHOWERS,
  solarLongitude,
  streamArc,
  streamMeet,
  timeAtSolarLongitude,
} from "./meteors";
import { tdbFromUtc } from "./time/scales";

const DAY = 86_400;

function tdbOf(iso: string): number {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)Z$/.exec(iso)!;
  return tdbFromUtc(+m[1]!, +m[2]!, +m[3]!, +m[4]! * 3600 + +m[5]! * 60 + +m[6]!);
}

const show = (code: string) => SHOWERS.find((s) => s.code === code)!;

describe("meteor showers", () => {
  it("VN-SCN-021: Earth's solar longitude at the IMO 2026 maxima matches IMO's listed longitude", () => {
    // IMO Calendar 2026: Perseids August 13, 02h to 04h UT, node at 140.0 to 140.1; Geminids December 14, 14h UT, 262.2.
    expect(solarLongitude(tdbOf("2026-08-13T02:00:00Z"))).toBeCloseTo(140.0, 1);
    expect(solarLongitude(tdbOf("2026-08-13T04:00:00Z"))).toBeCloseTo(140.1, 1);
    expect(solarLongitude(tdbOf("2026-12-14T14:00:00Z"))).toBeCloseTo(262.2, 1);
    const t = tdbOf("2026-05-06T12:00:00Z");
    expect(Math.abs(timeAtSolarLongitude(45.5, t) - t)).toBeLessThan(DAY);
  });

  // VN-SCN-021: Earth's path meets each stream within 2 days of the shower's listed peak. The Orionids are the
  // exception, D-046: Halley's present orbit passes Earth's 0.15 AU off and 4 days after the Orionid maximum.
  for (const code of ["ETA", "PER", "GEM"]) {
    it(`VN-SCN-021: Earth meets the ${code} stream within 2 days of the IMO peak`, () => {
      const s = show(code);
      const peak = tdbOf(s.peakUtc);
      const meet = meetTime(s, peak);
      expect(Math.abs(meet - peak) / DAY).toBeLessThan(2);
      // the parent's orbit passes close: within 0.1 AU of Earth's
      expect(streamMeet(s, peak).distanceKm / AU_KM).toBeLessThan(0.1);
    });
  }

  it("VN-SCN-021 (D-046 open): the Orionid stream from Halley's present orbit is 2 to 5 days late", () => {
    const s = show("ORI");
    const peak = tdbOf(s.peakUtc);
    const days = (meetTime(s, peak) - peak) / DAY;
    expect(days).toBeGreaterThan(2);
    expect(days).toBeLessThan(5);
  });

  it("VN-SCN-021: the Perseids' parent passes within 0.01 AU of Earth's orbit", () => {
    const m = streamMeet(show("PER"), tdbOf("2026-08-13T03:00:00Z"));
    expect(m.distanceKm / AU_KM).toBeLessThan(0.01);
    expect(Math.hypot(m.point[0]!, m.point[1]!, m.point[2]!) / AU_KM).toBeCloseTo(1.01, 1);
  });

  it("streamArc spans the asked length either side of the meeting point", () => {
    const s = show("GEM");
    const m = streamMeet(s, tdbOf(s.peakUtc));
    const out = new Float64Array(3 * 9);
    streamArc(s, m, 0.2 * AU_KM, 9, out);
    for (let c = 0; c < 3; c++) expect(out[12 + c]).toBeCloseTo(m.point[c]!, 0);
    let len = 0;
    for (let k = 1; k < 9; k++)
      len += Math.hypot(
        out[3 * k]! - out[3 * k - 3]!,
        out[3 * k + 1]! - out[3 * k - 2]!,
        out[3 * k + 2]! - out[3 * k - 1]!,
      );
    expect(len / AU_KM).toBeGreaterThan(0.38);
    expect(len / AU_KM).toBeLessThan(0.42);
  });

  it("VN-PRF-004 (D-055): finding every stream's meeting point does not hold up the first frame", () => {
    // Runs before the first frame. It took about 0.8 s of the 3 s budget; now a few ms. Best of three, wide margin.
    const t = tdbOf("2026-12-22T00:00:00Z");
    let best = Infinity;
    for (let k = 0; k < 3; k++) {
      const start = performance.now();
      for (const s of SHOWERS) streamMeet(s, t);
      best = Math.min(best, performance.now() - start);
    }
    expect(best).toBeLessThan(100);
  });

  for (const s of SHOWERS) {
    it(`VN-SCN-021 (D-055): the ${s.code} meeting point is the closest of a dense scan of both orbits`, () => {
      const t = tdbOf(s.peakUtc);
      const m = streamMeet(s, t);
      expect(Math.sign(m.nu)).toBe(s.branch);
      // Earth's orbit as positions over a year, every 6 hours: independent of streamMeet's own search.
      const n = 1461;
      const earth = new Float64Array(3 * n);
      for (let k = 0; k < n; k++) earthPosition(t + k * 0.25 * DAY, earth, 3 * k);
      const p = new Float64Array(3);
      let best = Infinity;
      for (let j = 1; j < 600; j++) {
        orbitPosition(s.parent, (s.branch * j * Math.PI) / 600, p);
        for (let k = 0; k < n; k++)
          best = Math.min(
            best,
            Math.hypot(p[0]! - earth[3 * k]!, p[1]! - earth[3 * k + 1]!, p[2]! - earth[3 * k + 2]!),
          );
      }
      // the scan's own spacing is about 0.005 AU, so it can only miss the minimum from above, and by less than that
      expect(m.distanceKm).toBeLessThanOrEqual(best + 100);
      expect(best - m.distanceKm).toBeLessThan(0.01 * AU_KM);
    });
  }
});
