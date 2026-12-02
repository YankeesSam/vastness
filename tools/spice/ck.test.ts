// T-106 (VN-EXT-011): the C-kernel reader against CSPICE. Expected values come from CSPICE N0067 through spiceypy
// (tools/spice/reference.py), never from this code: synthetic type 2 and type 3 kernels (testdata/spice/synthetic.bc)
// probed with CKGP, the Voyager 1 clock (SCT2E, SCE2C), SPICE's built-in frame rotations and the Voyager bus
// attitude from NAIF's C-kernels (PXFORM ECLIPJ2000 to VGn_SC_BUS at 300 random epochs each).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { attitudeAt, readAttitude } from "../../src/core/attitude/track.ts";
import { createEphemeris, type EphemerisManifest } from "../../src/core/ephem/ephemeris.ts";
import { checkFrame, verifyTrack, type AttitudeIndex } from "./build.ts";
import { ckSegments, m2q, pointing, q2m, qangle } from "./ck.ts";
import { readDaf } from "./daf.ts";
import { fromEclipJ2000 } from "./frames.ts";
import { readTextKernel } from "./kernel.ts";
import { readSclk } from "./sclk.ts";
import { buildTrack, thin, type Run } from "./track.ts";

const dir = new URL("../../testdata/spice/", import.meta.url);
const json = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, dir), "utf8")) as T;

const maxDiff = (a: ArrayLike<number>, b: number[][]): number => {
  let d = 0;
  for (let i = 0; i < 9; i++) d = Math.max(d, Math.abs(a[i]! - b[Math.floor(i / 3)]![i % 3]!));
  return d;
};

describe("DAF and C-kernels", () => {
  const daf = readDaf(new Uint8Array(readFileSync(new URL("synthetic.bc", dir))));
  const segments = ckSegments(daf);
  const ref = json<{ cases: { inst: number; ticks: number; found: boolean; cmat: number[][] | null }[] }>(
    "synthetic.json",
  );

  it("VN-EXT-011: reads the summaries of a DAF/CK (types 2 and 3, with and without angular velocity)", () => {
    expect(daf.idword).toBe("DAF/CK");
    expect(segments.map((s) => [s.inst, s.ref, s.type])).toEqual([
      [-999002, 1, 2],
      [-999003, 1, 3],
      [-999004, 17, 3],
      [-999004, 17, 3],
    ]);
    expect(daf.arrays.map((a) => a.name)).toEqual(["t2", "t3av", "t3", "t3late"]);
  });

  it("VN-EXT-011: pointing matches CKGP (tolerance 0) at every probe: records, interpolation, gaps, priority", () => {
    const q = new Float64Array(4);
    let worst = 0;
    for (const c of ref.cases) {
      const p = pointing(segments, c.inst, c.ticks, q);
      expect(p !== null, `${c.inst} at ${c.ticks}`).toBe(c.found);
      if (p && c.cmat) worst = Math.max(worst, maxDiff(q2m(q), c.cmat));
    }
    expect(ref.cases.filter((c) => !c.found).length).toBeGreaterThan(10);
    expect(worst).toBeLessThan(1e-12);
  });

  it("rejects what is not an IEEE C-kernel", () => {
    const bytes = new Uint8Array(readFileSync(new URL("synthetic.bc", dir)));
    const vax = bytes.slice();
    vax.set(new TextEncoder().encode("VAX-GFLT"), 88);
    expect(() => readDaf(vax)).toThrow(/binary format/);
    const spk = bytes.slice();
    spk.set(new TextEncoder().encode("DAF/SPK "), 0);
    expect(() => ckSegments(readDaf(spk))).toThrow(/not a C-kernel/);
  });
});

describe("text kernels and SCLK", () => {
  it("reads assignments only inside data sections, with += and quoted strings", () => {
    const pool = readTextKernel(
      [
        "KPL/FK",
        "A = ( 1 ) is not data",
        "\\begindata",
        "  NAME_1 = ( 'it''s', 'x' )",
        "  NUMS = ( 1.5D+02, -2E-1",
        "           3 )",
        "  NUMS += 4",
        "  WHEN = @2000-JAN-01",
        "\\begintext",
        "  B = ( 2 )",
      ].join("\n"),
    );
    expect([...pool.keys()]).toEqual(["NAME_1", "NUMS", "WHEN"]);
    expect(pool.get("NAME_1")).toEqual(["it's", "x"]);
    expect(pool.get("NUMS")).toEqual([150, -0.2, 3, 4]);
    expect(pool.get("WHEN")).toEqual(["@2000-JAN-01"]);
  });

  it("VN-EXT-011: Voyager 1 clock ticks to TDB and back as SCT2E and SCE2C", () => {
    const ref = json<{ to_et: { ticks: number; et: number }[]; to_ticks: { et: number; ticks: number }[] }>(
      "sclk.json",
    );
    const sclk = readSclk(readFileSync(new URL("vg100051.tsc", dir), "utf8"), -31);
    for (const r of ref.to_et) expect(Math.abs(sclk.toEt(r.ticks) - r.et), `ticks ${r.ticks}`).toBeLessThan(1e-5);
    for (const r of ref.to_ticks) expect(Math.abs(sclk.toTicks(r.et) - r.ticks), `et ${r.et}`).toBeLessThan(1e-3);
  });
});

describe("frames", () => {
  it("VN-EXT-011: ECLIPJ2000 to J2000 and to ECLIPB1950 as SPICE's built-in frames", () => {
    const ref = json<{ eclipj2000_to_eclipb1950: number[][]; j2000_to_eclipj2000: number[][] }>("frames.json");
    expect(maxDiff(fromEclipJ2000(18), ref.eclipj2000_to_eclipb1950)).toBeLessThan(1e-14);
    const j = fromEclipJ2000(1);
    const t = [0, 3, 6, 1, 4, 7, 2, 5, 8].map((i) => j[i]!);
    expect(maxDiff(t, ref.j2000_to_eclipj2000)).toBeLessThan(1e-15);
  });
});

describe("attitude tracks", () => {
  const index = JSON.parse(
    readFileSync(new URL("../../public/attitude/index.json", import.meta.url), "utf8"),
  ) as AttitudeIndex;
  const track = (name: string) => {
    const b = readFileSync(new URL(`../../public/attitude/${name}.bin`, import.meta.url));
    return { bytes: new Uint8Array(b), track: readAttitude(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
  };

  for (const n of [1, 2]) {
    it(`VN-EXT-011: Voyager ${n}'s shipped track agrees with CSPICE PXFORM within the tolerance at 300 epochs`, () => {
      const name = `voyager-${n}`;
      const e = index.craft[name]!;
      const { bytes, track: t } = track(name);
      expect(verifyTrack(e, bytes)).toEqual([]);
      expect(t.frame).toBe(-31000 - 1000 * (n - 1));
      const ref = json<{ frame: string; samples: { et: number; m: number[][] }[] }>(`voyager-${n}.json`);
      expect(ref.frame).toBe(e.body_frame);
      const q = new Float64Array(4);
      const want = new Float64Array(4);
      let worst = 0;
      let missing = 0;
      for (const s of ref.samples) {
        if (!attitudeAt(t, s.et, q)) {
          missing++;
          continue;
        }
        m2q(s.m.flat(), want);
        worst = Math.max(worst, qangle(q, want));
      }
      expect(missing).toBe(0);
      expect((worst * 180) / Math.PI).toBeLessThanOrEqual(index.tolerance_deg);
      expect(e.max_error_deg).toBeLessThanOrEqual(index.tolerance_deg);
      expect(bytes.length).toBeLessThanOrEqual(512 * 1024);
    });
  }

  it("VN-EXT-011: thinning keeps every record within the tolerance, and the format round-trips", () => {
    // a slow coning motion sampled every 10 s, with a quarter-turn jump that must survive thinning
    const n = 2000;
    const times = Float64Array.from({ length: n }, (_, i) => 1000 + 10 * i);
    const quats = new Float64Array(4 * n);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6 + (i >= 1200 ? Math.PI / 2 : 0);
      const half = 0.3;
      const q = [Math.cos(half), Math.sin(half) * Math.cos(a), Math.sin(half) * Math.sin(a), 0];
      quats.set(q, 4 * i);
    }
    const run: Run = { times, quats };
    const tol = (0.05 * Math.PI) / 180;
    const th = thin(run, tol);
    expect(th.times.length).toBeLessThan(n / 4);
    const built = buildTrack(
      -1,
      [run, { times: Float64Array.of(1e6, 1e6 + 60), quats: Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0) }],
      0.1,
    );
    expect(built.maxErrorDeg).toBeLessThanOrEqual(0.1);
    expect(built.runs).toBe(2);
    const t = readAttitude(built.bytes.buffer.slice(0) as ArrayBuffer);
    const q = new Float64Array(4);
    expect(attitudeAt(t, 999, q)).toBe(false);
    expect(attitudeAt(t, 1000 + 10 * (n - 1) + 1, q)).toBe(false); // the gap between the runs
    expect(attitudeAt(t, 1e6 + 30, q)).toBe(true);
    expect(qangle(q, [Math.SQRT1_2, Math.SQRT1_2, 0, 0])).toBeLessThan(1e-3);
    expect(attitudeAt(t, 1e6 + 61, q)).toBe(false);
    expect(() => readAttitude(new ArrayBuffer(24))).toThrow(/not an attitude track/);
  });

  it("the frame kernel check finds the body frame and its clock", () => {
    const fk = ["\\begindata", "FRAME_VG1_SC_BUS = -31000", "CK_-31000_SCLK = -31", "\\begintext"].join("\n");
    expect(() => checkFrame(fk, "VG1_SC_BUS", -31000, -31)).not.toThrow();
    expect(() => checkFrame(fk, "VG1_SC_BUS", -31000, -32)).toThrow(/SCLK/);
  });
});

describe("attitude against the ephemeris", () => {
  it("VN-EXT-011: by the shipped tracks each Voyager's antenna (bus -Z) points at Earth (Horizons, F3) within 0.5°", async () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../public/ephem/index.json", import.meta.url), "utf8"),
    ) as EphemerisManifest;
    const eph = createEphemeris(
      manifest,
      async (f) => new Uint8Array(readFileSync(new URL(`../../public/ephem/${f}`, import.meta.url))),
    );
    for (const [id, name] of [
      [-31, "voyager-1"],
      [-32, "voyager-2"],
    ] as const) {
      const b = readFileSync(new URL(`../../public/attitude/${name}.bin`, import.meta.url));
      const track = readAttitude(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
      // TDB seconds past J2000 of 1979-03-01, 1990-02-14, 2010-01-01 and 2026-01-01 (UTC midnight; a minute is ample)
      for (const t of [-655_646_400, -312_206_400, 315_576_000, 820_454_400]) {
        await eph.load(t, [id, 399]);
        const v = new Float64Array(6);
        const e = new Float64Array(6);
        expect(eph.state(id, t, v)).toBe("ok");
        expect(eph.state(399, t, e)).toBe("ok");
        const q = new Float64Array(4);
        expect(attitudeAt(track, t, q)).toBe(true);
        const c = q2m(q);
        const d = [0, 1, 2].map((k) => e[k]! - v[k]!);
        const n = Math.hypot(...d);
        const cos = -(c[6]! * d[0]! + c[7]! * d[1]! + c[8]! * d[2]!) / n;
        expect((Math.acos(Math.min(1, cos)) * 180) / Math.PI, `${name} at ${t}`).toBeLessThan(0.5);
      }
    }
  });
});
