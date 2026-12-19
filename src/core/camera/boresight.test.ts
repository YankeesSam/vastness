// T-258 (VN-CAM-007): the view along an instrument from an attitude sample. Reference values are CSPICE's (CKGP for
// the narrow-angle camera, PXFORM to the wide-angle one, GETFOV; testdata/spice/ride.json, tools/spice/
// reference_ride.py), never this code's.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PointingEntry, RideInstrument } from "../attitude/track";
import { boresightView, createRideView, fovSpan, rideOffer } from "./boresight";

interface Ride {
  craft: Record<
    string,
    {
      na_to_wa: number[][];
      fov: Record<string, { frame: string; boresight: number[]; corners: number[][] }>;
      samples: { et: number; found: boolean; m: number[][] | null }[];
    }
  >;
}
const ref = JSON.parse(readFileSync(new URL("../../../testdata/spice/ride.json", import.meta.url), "utf8")) as Ride;

/** Unit quaternion (w, x, y, z, SPICE order) of a row-major rotation matrix (the reference's), by Shepperd. */
function m2q(m: number[][]): number[] {
  const [[a, b, c], [d, e, f], [g, h, i]] = m as [number[], number[], number[]];
  const t = a! + e! + i!;
  if (t > 0) {
    const s = 2 * Math.sqrt(1 + t);
    return [s / 4, (h! - f!) / s, (c! - g!) / s, (d! - b!) / s];
  }
  if (a! >= e! && a! >= i!) {
    const s = 2 * Math.sqrt(1 + a! - e! - i!);
    return [(h! - f!) / s, s / 4, (b! + d!) / s, (c! + g!) / s];
  }
  if (e! >= i!) {
    const s = 2 * Math.sqrt(1 - a! + e! - i!);
    return [(c! - g!) / s, (b! + d!) / s, s / 4, (f! + h!) / s];
  }
  const s = 2 * Math.sqrt(1 - a! - e! + i!);
  return [(d! - b!) / s, (c! + g!) / s, (f! + h!) / s, s / 4];
}

const mul = (a: number[][], b: number[][]) =>
  a.map((r) => [0, 1, 2].map((j) => r[0]! * b[0]![j]! + r[1]! * b[1]![j]! + r[2]! * b[2]![j]!));
/** Ecliptic vector to scene axes. */
const scene = (v: number[]) => [v[0]!, v[2]!, -v[1]!];
/** Row k of a matrix: an instrument axis in the frame it is turned from. */
const row = (m: number[][], k: number) => m[k]!;
/** M^T v, normalised. */
const back = (m: number[][], v: number[]) => {
  const r = [0, 1, 2].map((j) => m[0]![j]! * v[0]! + m[1]![j]! * v[1]! + m[2]![j]! * v[2]!);
  const n = Math.hypot(...r);
  return r.map((x) => x / n);
};
/** Angle between unit vectors, rad (acos resolves no finer than about 1.5e-8 rad near 0). */
const angle = (a: ArrayLike<number>, b: number[]) =>
  Math.acos(Math.min(1, a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!));

describe("boresight", () => {
  const r = ref.craft["voyager-1"]!;
  const sample = r.samples.find((s) => s.found)!;
  const na: RideInstrument = {
    id: "issna",
    name: "Narrow-angle camera",
    frame: "VG1_ISSNA",
    turn: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    boresight: r.fov.VG1_ISSNA!.boresight,
    corners: r.fov.VG1_ISSNA!.corners,
  };
  const wa: RideInstrument = {
    ...na,
    id: "isswa",
    frame: "VG1_ISSWA",
    turn: r.na_to_wa,
    corners: r.fov.VG1_ISSWA!.corners,
  };

  it("VN-CAM-007: the narrow-angle boresight, up and corners from a CKGP attitude sample", () => {
    const v = boresightView(m2q(sample.m!), na, createRideView(4));
    // the boresight (+Z) in ecliptic J2000 is the C-matrix's third row
    expect(angle(v.forward, scene(row(sample.m!, 2)))).toBeLessThan(1e-7);
    expect(angle(v.up, scene(row(sample.m!, 1)))).toBeLessThan(1e-7);
    na.corners.forEach((c, i) =>
      expect(angle(v.corners.subarray(3 * i, 3 * i + 3), scene(back(sample.m!, c)))).toBeLessThan(1e-7),
    );
  });

  it("VN-CAM-007: the wide-angle boresight through the frame kernel's turn (PXFORM), 0.040° off the narrow one (its 0.275° is a twist)", () => {
    const m = mul(r.na_to_wa, sample.m!);
    const v = boresightView(m2q(sample.m!), wa, createRideView(4));
    expect(angle(v.forward, scene(row(m, 2)))).toBeLessThan(1e-7);
    const off = (angle(v.forward, scene(row(sample.m!, 2))) * 180) / Math.PI;
    // the frame kernel's turns about x and y, -0.0247° and 0.0315° (vg1_v02.tf)
    expect(off).toBeCloseTo(Math.hypot(0.0247, 0.0315), 4);
    wa.corners.forEach((c, i) =>
      expect(angle(v.corners.subarray(3 * i, 3 * i + 3), scene(back(m, c)))).toBeLessThan(1e-7),
    );
  });

  it("VN-CAM-007: the fields of view span 0.424° (narrow) and 3.17° (wide) corner to corner across a side", () => {
    // corners at tan = 0.0037 and 0.02765 on each axis: the diagonal half-angle atan(sqrt(2) tan)
    expect((fovSpan(na) * 180) / Math.PI).toBeCloseTo((2 * Math.atan(Math.SQRT2 * 0.003700098) * 180) / Math.PI, 9);
    expect((fovSpan(wa) * 180) / Math.PI).toBeCloseTo((2 * Math.atan(Math.SQRT2 * 0.02765) * 180) / Math.PI, 9);
  });
});

describe("ride along offered", () => {
  const p: PointingEntry = {
    file: "x.bin",
    frame: "VG1_ISSNA",
    tolerance_s: 600,
    // 1979-01-04 .. 1979-04-13 and 1980-08-23 .. 1980-12-15, roughly
    spans: [
      [-662_558_400, -654_004_800],
      [-610_632_000, -600_984_000],
    ],
    instruments: [],
    note: "",
  };

  it("VN-CAM-007: outside the camera pointing the option says why; inside it is offered or names the nearest image", () => {
    expect(rideOffer("Voyager 2", null, 0)).toEqual({
      offered: false,
      text: "No public instrument pointing for Voyager 2.",
    });
    const out = rideOffer("Voyager 1", p, 0);
    expect(out.offered).toBe(false);
    expect(out.text).toMatch(
      /^Voyager 1's camera pointing covers only 1979-01-0\d to 1979-04-1\d, 1980-08-2\d to 1980-12-1\d\.$/,
    );
    const t = -658_000_000;
    expect(rideOffer("Voyager 1", p, t).offered).toBe(true);
    expect(rideOffer("Voyager 1", p, t, t + 599).offered).toBe(true);
    const far = rideOffer("Voyager 1", p, t, t - 3600);
    expect(far.offered).toBe(false);
    expect(far.text).toMatch(
      /^No image within 10 minutes of this time; the nearest was taken 1979-\d\d-\d\d \d\d:\d\d UTC\.$/,
    );
  });
});
