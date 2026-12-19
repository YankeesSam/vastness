// T-258 (VN-CAM-007): ride along. The pieces the camera pointing is built from, against CSPICE N0067 through spiceypy
// (tools/spice/reference_ride.py, testdata/spice/ride.json), never against this code: C-kernel type 1 (CKGP with and
// without a tolerance), the old "NAIF/DAF" ID word of the Voyager camera kernels, the fixed frame from the narrow- to
// the wide-angle camera (PXFORM), the fields of view (GETFOV), and the shipped pointing tracks (CKGP with 600 s).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nearestKeyAt, readAttitude } from "../../src/core/attitude/track.ts";
import { createEphemeris, type EphemerisManifest } from "../../src/core/ephem/ephemeris.ts";
import { verifyTrack, type AttitudeIndex } from "./build.ts";
import { ckSegments, m2q, pointingNear, q2m, qangle } from "./ck.ts";
import { readDaf } from "./daf.ts";
import { fromEclipJ2000, mxm } from "./frames.ts";
import { readFov, tkRotation } from "./instruments.ts";
import { readTextKernel } from "./kernel.ts";

const dir = new URL("../../testdata/spice/", import.meta.url);
const text = (name: string) => readFileSync(new URL(name, dir), "utf8");

interface Fov {
  code: number;
  shape: string;
  frame: string;
  boresight: number[];
  corners: number[][];
}
interface Ride {
  synthetic1: {
    inst: number;
    ticks: number;
    tol: number;
    found: boolean;
    at: number | null;
    cmat: number[][] | null;
  }[];
  craft: Record<
    string,
    {
      inst: number;
      tolerance_s: number;
      na_to_wa: number[][];
      fov: Record<string, Fov>;
      samples: { et: number; found: boolean; image_et: number | null; m: number[][] | null }[];
    }
  >;
}
const ref = JSON.parse(text("ride.json")) as Ride;

const maxDiff = (a: ArrayLike<number>, b: number[][]): number => {
  let d = 0;
  for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(a[i]! - b[Math.floor(i / 3)]![i % 3]!));
  return d;
};

describe("C-kernel type 1 (discrete pointing)", () => {
  const bytes = new Uint8Array(readFileSync(new URL("synthetic1.bc", dir)));
  const segments = ckSegments(readDaf(bytes));

  it("VN-CAM-007: reads type 1 segments, B1950 and J2000, with and without angular velocity", () => {
    expect(segments.map((s) => [s.inst, s.ref, s.type, s.times.length])).toEqual([
      [-999001, 2, 1, 250],
      [-999011, 1, 1, 20],
    ]);
  });

  it("VN-CAM-007: pointing matches CKGP with tolerances 0 and 30 ticks: the nearest record, or none", () => {
    const q = new Float64Array(4);
    let worst = 0;
    for (const c of ref.synthetic1) {
      const p = pointingNear(segments, c.inst, c.ticks, c.tol, q);
      expect(p !== null, `${c.inst} at ${c.ticks} tol ${c.tol}`).toBe(c.found);
      if (!p || !c.cmat) continue;
      expect(p.ticks).toBe(c.at);
      // CKGP was asked in ECLIPJ2000; the segment's own frame is B1950 or J2000
      worst = Math.max(worst, maxDiff(mxm(q2m(q), fromEclipJ2000(p.segment.ref)), c.cmat));
    }
    expect(ref.synthetic1.filter((c) => c.found).length).toBeGreaterThan(40);
    expect(ref.synthetic1.filter((c) => !c.found).length).toBeGreaterThan(40);
    expect(worst).toBeLessThan(1e-12);
  });

  it("reads the old NAIF/DAF ID word of the Voyager camera kernels (a C-kernel by its ND 2 and NI 6)", () => {
    const old = bytes.slice();
    old.set(new TextEncoder().encode("NAIF/DAF"), 0);
    expect(ckSegments(readDaf(old)).length).toBe(2);
    const odd = bytes.slice();
    odd.set(new TextEncoder().encode("NAIF/XXX"), 0);
    expect(() => readDaf(odd)).toThrow(/ID word/);
  });
});

describe("instrument frames and fields of view", () => {
  for (const n of [1, 2]) {
    it(`VN-CAM-007: Voyager ${n}'s narrow- to wide-angle camera rotation as PXFORM from its frame kernel`, () => {
      const pool = readTextKernel(text(`vg${n}_v02.tf`));
      const m = tkRotation(pool, `VG${n}_ISSNA`, `VG${n}_ISSWA`);
      expect(maxDiff(m, ref.craft[`voyager-${n}`]!.na_to_wa)).toBeLessThan(1e-14);
    });
  }

  it("VN-CAM-007: the Voyager 1 cameras' fields of view as GETFOV from their instrument kernels", () => {
    const fov = ref.craft["voyager-1"]!.fov;
    for (const [file, name] of [
      ["vg1_issna_v02.ti", "VG1_ISSNA"],
      ["vg1_isswa_v01.ti", "VG1_ISSWA"],
    ] as const) {
      const want = fov[name]!;
      const got = readFov(readTextKernel(text(file)), want.code);
      expect(got).toEqual({
        shape: want.shape,
        frame: want.frame,
        boresight: want.boresight,
        corners: want.corners,
      });
    }
    expect(() => readFov(readTextKernel(text("vg1_issna_v02.ti")), -31102)).toThrow(/INS-31102/);
  });
});

describe("shipped camera pointing", () => {
  const index = JSON.parse(
    readFileSync(new URL("../../public/attitude/index.json", import.meta.url), "utf8"),
  ) as AttitudeIndex;

  for (const n of [1, 2]) {
    it(`VN-CAM-007: Voyager ${n}'s narrow-angle pointing agrees with CKGP (600 s) at 300 epochs within 0.01°`, () => {
      const name = `voyager-${n}`;
      const p = index.craft[name]!.pointing!;
      const r = ref.craft[name]!;
      expect(p.tolerance_s).toBe(r.tolerance_s);
      const b = readFileSync(new URL(`../../public/attitude/${p.file}`, import.meta.url));
      expect(verifyTrack(p, new Uint8Array(b))).toEqual([]);
      const track = readAttitude(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      expect(track.frame).toBe(-31101 - 1000 * (n - 1));
      const q = new Float64Array(4);
      const want = new Float64Array(4);
      let worst = 0;
      for (const s of r.samples) {
        const k = nearestKeyAt(track, s.et, p.tolerance_s, q);
        expect(k >= 0, `at ${s.et}`).toBe(s.found);
        if (k < 0) continue;
        expect(Math.abs(track.times[k]! - s.image_et!)).toBeLessThan(1e-3);
        m2q(s.m!.flat(), want);
        worst = Math.max(worst, qangle(q, want));
      }
      expect(r.samples.filter((s) => !s.found).length).toBeGreaterThan(20);
      expect((worst * 180) / Math.PI).toBeLessThan(0.01);
      // the instruments: their fields of view and the turn from the pointing frame, as GETFOV and PXFORM
      const [na, wa] = p.instruments;
      expect(na!.frame).toBe(`VG${n}_ISSNA`);
      expect(
        maxDiff(na!.turn.flat(), [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ]),
      ).toBe(0);
      expect(wa!.frame).toBe(`VG${n}_ISSWA`);
      expect(maxDiff(wa!.turn.flat(), r.na_to_wa)).toBeLessThan(1e-14);
      expect(wa!.corners).toEqual(r.fov[`VG${n}_ISSWA`]!.corners);
      expect(na!.corners).toEqual(r.fov[`VG${n}_ISSNA`]!.corners);
    });
  }
});

describe("camera pointing against the ephemeris", () => {
  it("VN-CAM-007: by the shipped pointing, most of Voyager 1's narrow-angle images of 8-19 March 1979 are on Jupiter (Horizons, F3)", async () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../public/ephem/index.json", import.meta.url), "utf8"),
    ) as EphemerisManifest;
    const eph = createEphemeris(
      manifest,
      async (f) => new Uint8Array(readFileSync(new URL(`../../public/ephem/${f}`, import.meta.url))),
    );
    const b = readFileSync(new URL("../../public/attitude/voyager-1-issna.bin", import.meta.url));
    const track = readAttitude(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    const JUPITER_KM = 71_492; // equatorial radius (IAU 2015)
    const v = new Float64Array(6);
    const j = new Float64Array(6);
    let images = 0;
    let onJupiter = 0;
    // TDB seconds past J2000 of about 1979-03-08 08:00 and 1979-03-19 22:00, the outbound look back at Jupiter
    for (let k = 0; k < track.times.length; k++) {
      const t = track.times[k]!;
      if (t < -657_000_000 || t > -656_000_000) continue;
      await eph.load(t, [-31, 599]);
      expect(eph.state(-31, t, v)).toBe("ok");
      expect(eph.state(599, t, j)).toBe("ok");
      const c = q2m(track.quats.subarray(4 * k, 4 * k + 4));
      const d = [0, 1, 2].map((a) => j[a]! - v[a]!);
      const n = Math.hypot(...d);
      // the boresight (+Z) is the C-matrix's third row
      const off = Math.acos((c[6]! * d[0]! + c[7]! * d[1]! + c[8]! * d[2]!) / n) - Math.asin(JUPITER_KM / n);
      images++;
      if ((off * 180) / Math.PI < 0.5) onJupiter++;
    }
    expect(images).toBeGreaterThan(400);
    expect(onJupiter / images).toBeGreaterThan(0.75);
  });
});
